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
 * Compile with: cl /O2 windows-paste-helper.c /Fe:windows-paste-helper.exe user32.lib
 * Or with MinGW: gcc -O2 windows-paste-helper.c -o windows-paste-helper.exe -luser32
 */

#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdio.h>
#include <string.h>

#define PASTE_KEYS_NORMAL 4
#define PASTE_KEYS_TERMINAL 6

/* Gives clipboard managers time to finish with the text that was just copied */
#define CLIPBOARD_SETTLE_MS 10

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

int main(void) {
    char line[32];

    Answer("READY");
    while (fgets(line, sizeof(line), stdin)) {
        line[strcspn(line, "\r\n")] = '\0';
        if (strcmp(line, "PASTE") == 0) {
            Paste();
        }
    }
    return 0;
}
