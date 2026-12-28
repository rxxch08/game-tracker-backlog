import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { describeNumberLimits, parseNumberInput, type NumberLimits } from "../utils/numbers.js";

type CommitNumberInputProps = NumberLimits & {
  name: string;
  label: string;
  value: number;
  disabled?: boolean;
  format?: (value: number) => string;
  onCommit: (value: number) => Promise<boolean>;
};

export const CommitNumberInput = ({
  name,
  label,
  value,
  disabled,
  format = String,
  onCommit,
  ...limits
}: CommitNumberInputProps) => {
  const [draft, setDraft] = useState(() => format(value));
  const [inputError, setInputError] = useState<string | null>(null);
  const pending = useRef(false);

  useEffect(() => {
    setDraft(format(value));
    setInputError(null);
  }, [value, format]);

  const commit = async () => {
    if (pending.current) return;
    const parsed = parseNumberInput(draft, limits);
    if (parsed === null) {
      setInputError(describeNumberLimits(limits));
      setDraft(format(value));
      return;
    }
    if (parsed === value) {
      setInputError(null);
      setDraft(format(value));
      return;
    }

    pending.current = true;
    try {
      const ok = await onCommit(parsed);
      setInputError(null);
      setDraft(format(ok ? parsed : value));
    } finally {
      pending.current = false;
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.blur();
    }
  };

  return (
    <div className="field commit-field">
      <label htmlFor={name}>{label}</label>
      <div className="input-frame">
        <input
          id={name}
          className="input"
          type="text"
          inputMode="decimal"
          aria-invalid={inputError ? true : undefined}
          aria-describedby={inputError ? `${name}-error` : undefined}
          disabled={disabled}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            void commit();
          }}
        />
      </div>
      {inputError && (
        <span className="field-hint" id={`${name}-error`} style={{ color: "var(--error)" }}>
          {inputError}
        </span>
      )}
    </div>
  );
};
