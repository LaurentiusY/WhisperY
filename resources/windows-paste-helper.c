/**
 * Windows paste helper for WhisperY
 *
 * Runs as long as WhisperY does. For every "PASTE" line on stdin it sends the paste
 * shortcut to the foreground window with SendInput:
 *   - Ctrl+V for normal applications
 *   - Ctrl+Shift+V for terminal emulators
 * It presses no key before it has read such a line, and ends when stdin closes.
 *
 * Answers on stdout, one line each:
 *   READY            Started, commands are read from now on
 *   PASTE_OK         The shortcut was sent
 *   NOT_SENT <code>  No key was pressed
 *   PASTE_PARTIAL    Only some of the key presses were sent
 *
 * Terminal detection uses two strategies:
 *   1. Window class name (fast, works for native terminals)
 *   2. Executable name (fallback, catches Electron-based terminals like Termius)
 *
 * A second thread keeps the Windows audio engine ready, so that recordings start without
 * a delay. See KeepAudioEngineReady.
 *
 * Compile with: cl /O2 windows-paste-helper.c /Fe:windows-paste-helper.exe user32.lib ole32.lib
 * Or with MinGW: gcc -O2 windows-paste-helper.c -o windows-paste-helper.exe -luser32 -lole32
 */

#define WIN32_LEAN_AND_MEAN
#define COBJMACROS
#include <windows.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <stdio.h>
#include <string.h>

#define PASTE_KEYS_NORMAL 4
#define PASTE_KEYS_TERMINAL 6

/* Gives clipboard managers time to finish with the text that was just copied */
#define CLIPBOARD_SETTLE_MS 10

/* Windows stops the audio engine after more than 6 seconds without use */
#define AUDIO_QUERY_INTERVAL_MS 4000
#define USER_AWAY_MS (5 * 60 * 1000)

/* Defined here because not every SDK has a library with these ids for C */
static const GUID ID_MMDeviceEnumerator =
    {0xbcde0395, 0xe52f, 0x467c, {0x8e, 0x3d, 0xc4, 0x57, 0x92, 0x91, 0x69, 0x2e}};
static const GUID ID_IMMDeviceEnumerator =
    {0xa95664d2, 0x9614, 0x4f35, {0xa7, 0x46, 0xde, 0x8d, 0xb6, 0x36, 0x17, 0xe6}};
static const GUID ID_IAudioClient =
    {0x1cb9ad4c, 0xdbfa, 0x4c32, {0xb1, 0x78, 0xc2, 0xf5, 0x68, 0xa7, 0x03, 0xb2}};

static const char* TERMINAL_CLASSES[] = {
    "ConsoleWindowClass",
    "CASCADIA_HOSTING_WINDOW_CLASS",
    "mintty",
    "VirtualConsoleClass",
    "PuTTY",
    "Alacritty",
    "org.wezfurlong.wezterm",
    "Hyper",
    "TMobaXterm",
    "kitty",
    NULL
};

/* Electron-based terminals share Chrome_WidgetWin_1 as window class,
   so we detect them by executable name instead */
static const char* TERMINAL_EXES[] = {
    "termius.exe",
    "tabby.exe",
    "wave.exe",
    "rio.exe",
    NULL
};

static BOOL IsTerminalClass(const char* className) {
    for (int i = 0; TERMINAL_CLASSES[i] != NULL; i++) {
        if (_stricmp(className, TERMINAL_CLASSES[i]) == 0) {
            return TRUE;
        }
    }
    return FALSE;
}

static BOOL GetExeName(HWND hwnd, char* exeName, DWORD exeNameSize) {
    DWORD pid = 0;
    GetWindowThreadProcessId(hwnd, &pid);
    if (pid == 0) return FALSE;

    HANDLE hProcess = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
    if (!hProcess) return FALSE;

    char exePath[MAX_PATH];
    DWORD pathLen = MAX_PATH;
    BOOL ok = QueryFullProcessImageNameA(hProcess, 0, exePath, &pathLen);
    CloseHandle(hProcess);

    if (!ok || pathLen == 0) return FALSE;

    const char* baseName = strrchr(exePath, '\\');
    baseName = baseName ? baseName + 1 : exePath;

    strncpy(exeName, baseName, exeNameSize - 1);
    exeName[exeNameSize - 1] = '\0';
    return TRUE;
}

static BOOL IsTerminalExe(const char* exeName) {
    for (int i = 0; TERMINAL_EXES[i] != NULL; i++) {
        if (_stricmp(exeName, TERMINAL_EXES[i]) == 0) {
            return TRUE;
        }
    }
    return FALSE;
}

static void SetKey(INPUT* input, WORD vk, DWORD flags) {
    input->type = INPUT_KEYBOARD;
    input->ki.wVk = vk;
    input->ki.wScan = (WORD)MapVirtualKeyA(vk, MAPVK_VK_TO_VSC);
    input->ki.dwFlags = flags;
}

/* Modifier keys that may interfere with SendInput if held by the user's
   hotkey.  We check left/right-specific variants since GetAsyncKeyState
   reports physical key state per side. */
static const WORD MODIFIER_VKS[] = {
    VK_LCONTROL, VK_RCONTROL,
    VK_LSHIFT,   VK_RSHIFT,
    VK_LMENU,    VK_RMENU,
    VK_LWIN,     VK_RWIN,
};
#define NUM_MODIFIERS (sizeof(MODIFIER_VKS) / sizeof(MODIFIER_VKS[0]))

/* Release any modifier keys that are currently held down so they don't
   contaminate the paste keystroke.  Returns the count of keys released;
   the caller must pass the same arrays back to RestoreModifiers(). */
static int ReleaseModifiers(INPUT* released, WORD* releasedVKs) {
    int count = 0;
    for (int i = 0; i < (int)NUM_MODIFIERS; i++) {
        if (GetAsyncKeyState(MODIFIER_VKS[i]) & 0x8000) {
            releasedVKs[count] = MODIFIER_VKS[i];
            SetKey(&released[count], MODIFIER_VKS[i], KEYEVENTF_KEYUP);
            count++;
        }
    }
    if (count > 0) {
        SendInput((UINT)count, released, sizeof(INPUT));
    }
    return count;
}

/* Re-press modifier keys that were released by ReleaseModifiers(). */
static void RestoreModifiers(WORD* releasedVKs, int count) {
    if (count == 0) return;
    INPUT restore[NUM_MODIFIERS];
    ZeroMemory(restore, sizeof(restore));
    for (int i = 0; i < count; i++) {
        SetKey(&restore[i], releasedVKs[i], 0);
    }
    SendInput((UINT)count, restore, sizeof(INPUT));
}

static UINT SendPasteNormal(void) {
    INPUT inputs[PASTE_KEYS_NORMAL];
    ZeroMemory(inputs, sizeof(inputs));

    SetKey(&inputs[0], VK_LCONTROL, 0);
    SetKey(&inputs[1], 'V', 0);
    SetKey(&inputs[2], 'V', KEYEVENTF_KEYUP);
    SetKey(&inputs[3], VK_LCONTROL, KEYEVENTF_KEYUP);

    return SendInput(PASTE_KEYS_NORMAL, inputs, sizeof(INPUT));
}

static UINT SendPasteTerminal(void) {
    INPUT inputs[PASTE_KEYS_TERMINAL];
    ZeroMemory(inputs, sizeof(inputs));

    SetKey(&inputs[0], VK_LCONTROL, 0);
    SetKey(&inputs[1], VK_LSHIFT, 0);
    SetKey(&inputs[2], 'V', 0);
    SetKey(&inputs[3], 'V', KEYEVENTF_KEYUP);
    SetKey(&inputs[4], VK_LSHIFT, KEYEVENTF_KEYUP);
    SetKey(&inputs[5], VK_LCONTROL, KEYEVENTF_KEYUP);

    return SendInput(PASTE_KEYS_TERMINAL, inputs, sizeof(INPUT));
}

static BOOL IsTerminalWindow(HWND hwnd) {
    char className[256];
    if (GetClassNameA(hwnd, className, sizeof(className)) > 0 && IsTerminalClass(className)) {
        return TRUE;
    }

    char exeName[MAX_PATH] = {0};
    return GetExeName(hwnd, exeName, sizeof(exeName)) && IsTerminalExe(exeName);
}

static void Answer(const char* text) {
    printf("%s\n", text);
    fflush(stdout);
}

static void Paste(void) {
    Sleep(CLIPBOARD_SETTLE_MS);

    HWND hwnd = GetForegroundWindow();
    if (!hwnd) {
        Answer("NOT_SENT no-window");
        return;
    }
    BOOL isTerminal = IsTerminalWindow(hwnd);

    /* Release any modifier keys held by the user's hotkey so they don't
       contaminate the paste keystroke (e.g. Ctrl+Win held → Ctrl+Win+V). */
    INPUT releasedInputs[NUM_MODIFIERS];
    WORD  releasedVKs[NUM_MODIFIERS];
    ZeroMemory(releasedInputs, sizeof(releasedInputs));
    int releasedCount = ReleaseModifiers(releasedInputs, releasedVKs);

    UINT expected = isTerminal ? PASTE_KEYS_TERMINAL : PASTE_KEYS_NORMAL;
    UINT sent = isTerminal ? SendPasteTerminal() : SendPasteNormal();
    DWORD error = GetLastError();

    RestoreModifiers(releasedVKs, releasedCount);

    if (sent == expected) {
        Answer("PASTE_OK");
    } else if (sent == 0) {
        char text[32];
        snprintf(text, sizeof(text), "NOT_SENT %lu", error);
        Answer(text);
    } else {
        Answer("PASTE_PARTIAL");
    }
}

static BOOL IsUserAway(void) {
    LASTINPUTINFO info = {sizeof(info), 0};
    return GetLastInputInfo(&info) && GetTickCount() - info.dwTime > USER_AWAY_MS;
}

static void QueryAudioEngine(IMMDeviceEnumerator* enumerator) {
    IMMDevice* device = NULL;
    IAudioClient* client = NULL;
    REFERENCE_TIME defaultPeriod, minimumPeriod;

    if (FAILED(IMMDeviceEnumerator_GetDefaultAudioEndpoint(enumerator, eRender, eConsole, &device))) {
        return;
    }
    if (SUCCEEDED(IMMDevice_Activate(device, &ID_IAudioClient, CLSCTX_ALL, NULL, (void**)&client))) {
        IAudioClient_GetDevicePeriod(client, &defaultPeriod, &minimumPeriod);
        IAudioClient_Release(client);
    }
    IMMDevice_Release(device);
}

/* Starting the audio engine takes Windows about half a second, which would be missing at
   the beginning of a recording. Asking an output device for its timing keeps the engine
   ready. It opens no stream: no microphone is used, nothing is played, and the computer
   can still go to sleep. */
static DWORD WINAPI KeepAudioEngineReady(LPVOID unused) {
    (void)unused;
    IMMDeviceEnumerator* enumerator = NULL;

    if (FAILED(CoInitializeEx(NULL, COINIT_MULTITHREADED))) return 1;
    if (FAILED(CoCreateInstance(&ID_MMDeviceEnumerator, NULL, CLSCTX_ALL, &ID_IMMDeviceEnumerator,
                                (void**)&enumerator))) {
        return 1;
    }
    for (;;) {
        if (!IsUserAway()) QueryAudioEngine(enumerator);
        Sleep(AUDIO_QUERY_INTERVAL_MS);
    }
}

int main(void) {
    char line[32];

    HANDLE audioThread = CreateThread(NULL, 0, KeepAudioEngineReady, NULL, 0, NULL);
    if (audioThread) CloseHandle(audioThread);

    Answer("READY");
    while (fgets(line, sizeof(line), stdin)) {
        line[strcspn(line, "\r\n")] = '\0';
        if (strcmp(line, "PASTE") == 0) {
            Paste();
        }
    }
    return 0;
}
