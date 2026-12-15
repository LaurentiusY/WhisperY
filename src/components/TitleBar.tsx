import WindowControls from "./WindowControls";

interface TitleBarProps {
  className?: string;
}

export default function TitleBar({ className = "" }: TitleBarProps) {
  return (
    <div className={`bg-background border-b border-border select-none ${className}`}>
      <div className="flex items-center justify-end h-12 px-4" style={{ WebkitAppRegion: "drag" }}>
        <div className="flex items-center gap-2" style={{ WebkitAppRegion: "no-drag" }}>
          <WindowControls />
        </div>
      </div>
    </div>
  );
}
