export default function Icon({ name, className = "", fill = false, style }: { name: string; className?: string; fill?: boolean; style?: React.CSSProperties }) {
  return (
    <span aria-hidden className={`material-symbols-outlined ${fill ? "icon-fill" : ""} ${className}`} style={style}>
      {name}
    </span>
  );
}
