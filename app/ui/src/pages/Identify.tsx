export function Identify({ label }: { label: string }) {
  return (
    <div className="flex h-full items-center justify-center border-[10px] border-seam bg-mat px-6 text-center text-on-mat">
      <div className="text-[64px] leading-none font-semibold tracking-[-0.03em] break-words">{label}</div>
    </div>
  );
}
