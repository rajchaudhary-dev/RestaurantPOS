"use client";

import { useState } from "react";
import { EyeIcon, EyeOffIcon } from "@/shared/ui/icons";

export function PasswordField({
  id,
  name,
  label,
  autoComplete,
  minLength,
  placeholder,
}: {
  id: string;
  name: string;
  label: string;
  autoComplete: string;
  minLength?: number;
  placeholder: string;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="rp-field">
      <div className="rp-label-row">
        <label htmlFor={id} className="rp-label">
          {label}
        </label>
        <span className="rp-hint">Min. 8 characters</span>
      </div>
      <div className="rp-input-group">
        <input
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          className="rp-input"
          required
          minLength={minLength}
          autoComplete={autoComplete}
          placeholder={placeholder}
        />
        <button
          type="button"
          className="rp-input-addon-btn"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
        >
          {visible ? <EyeOffIcon size={20} /> : <EyeIcon size={20} />}
        </button>
      </div>
    </div>
  );
}
