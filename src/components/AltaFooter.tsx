import altaLogo from "@/assets/alta-logo-white.png";

type AltaFooterProps = {
  /** Margine extra in basso (es. per evitare la bottom nav utenti). */
  bottomOffsetClass?: string;
};

export function AltaFooter({ bottomOffsetClass = "" }: AltaFooterProps) {
  return (
    <footer
      className={`mt-10 flex items-center justify-center gap-2 px-4 pb-6 text-[11px] text-muted-foreground ${bottomOffsetClass}`}
    >
      <span>© 2026 ALTA</span>
      <a
        href="https://altasystem.it"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Vai al sito ALTA System"
        className="inline-flex items-center transition-opacity hover:opacity-80"
      >
        <img src={altaLogo} alt="ALTA" className="h-4 w-auto" />
      </a>
    </footer>
  );
}
