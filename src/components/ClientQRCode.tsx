import type { CSSProperties } from "react";
import QRCode from "react-qr-code";

type QRCodeProps = {
  value: string;
  size?: number;
  style?: CSSProperties;
  className?: string;
};

export function ClientQRCode(props: QRCodeProps) {
  return <QRCode {...props} />;
}
