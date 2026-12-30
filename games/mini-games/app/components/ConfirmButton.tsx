import { useState } from "react";

/** 取り消せない操作は、同じ場所で一度確かめる。 */
export function ConfirmButton({ label, question, yes, disabled, onConfirm }: {
  label: string; question: string; yes: string; disabled: boolean; onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button className="btn" disabled={disabled} onClick={() => setAsking(true)}>{label}</button>;
  return (
    <span className="confirm" role="group" aria-label={question}>
      <span>{question}</span>
      <button
        className="btn btn-danger"
        disabled={disabled}
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
      >
        {yes}
      </button>
      <button className="btn" onClick={() => setAsking(false)}>やめる</button>
    </span>
  );
}
