import { useState } from "react";

/** 元に戻せない操作用。1回目で確認に変わり、2回目で実行する。 */
export function ConfirmButton({ label, confirmLabel, disabled, onConfirm }: {
  label: string; confirmLabel: string; disabled: boolean; onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button type="button" className="btn" disabled={disabled} onClick={() => setAsking(true)}>{label}</button>;
  return (
    <span className="confirm">
      <button
        type="button"
        className="btn btn-main"
        disabled={disabled}
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
      >
        {confirmLabel}
      </button>
      <button type="button" className="btn" onClick={() => setAsking(false)}>やめる</button>
    </span>
  );
}
