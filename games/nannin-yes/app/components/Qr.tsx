import QRCode from "qrcode";

/** QRコードを端末の中だけで作る。参加URLを外部サービスに送らない。 */
export function Qr({ value, className }: { value: string; className?: string }) {
  const { size, data } = QRCode.create(value, { errorCorrectionLevel: "M" }).modules;
  let path = "";
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) if (data[y * size + x]) path += `M${x} ${y}h1v1h-1z`;
  }
  // 読み取りには、まわりに4マス分の余白が必要。
  return (
    <svg viewBox={`-4 -4 ${size + 8} ${size + 8}`} className={className} role="img" aria-label="参加用QRコード" shapeRendering="crispEdges">
      <path d={`M-4-4h${size + 8}v${size + 8}H-4z`} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
