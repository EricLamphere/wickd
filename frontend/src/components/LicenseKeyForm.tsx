import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { LicenseKeyHelp } from './PolarPortalLink';
import { REASON_COPY } from './licenseReasons';

interface Props {
  portalUrl: string | null | undefined;
  submitLabel: string;
  onCancel?: () => void;
  /** Called once the new key is saved and Polar accepted it. */
  onActivated?: () => void;
}

/** License key input: saves the key (replacing any existing one) and checks it against Polar. */
export function LicenseKeyForm({ portalUrl, submitLabel, onCancel, onActivated }: Props) {
  const qc = useQueryClient();
  const [licenseKey, setLicenseKey] = useState('');
  const [error, setError] = useState<string | null>(null);

  const setKeyMutation = useMutation({
    mutationFn: (key: string) => api.license.set(key),
    onSuccess: (result) => {
      qc.setQueryData(['license'], result);
      qc.invalidateQueries({ queryKey: ['license'] });
      if (result.entitled) onActivated?.();
      else setError(REASON_COPY[result.reason] ?? 'License key was not accepted.');
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : 'Failed to activate license key.');
    },
  });

  const submit = () => {
    const key = licenseKey.trim();
    if (!key || setKeyMutation.isPending) return;
    setError(null);
    setKeyMutation.mutate(key);
  };

  return (
    <div className="flex flex-col gap-2">
      <input
        type="text"
        autoFocus
        value={licenseKey}
        onChange={(e) => setLicenseKey(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit();
          if (e.key === 'Escape') onCancel?.();
        }}
        placeholder="WICKD_-XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX"
        className="bg-surface-elevated border border-gray-700 rounded px-3 py-1.5 text-xs font-mono text-gray-100 placeholder-gray-600 focus:outline-none focus:ring-1 focus:ring-brand-500"
      />
      {error && <p className="text-xs text-red-400">{error}</p>}
      <LicenseKeyHelp portalUrl={portalUrl} />
      <div className="flex items-center justify-end gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 text-xs rounded border border-gray-700 text-gray-400 hover:text-gray-200 transition-colors"
          >
            Cancel
          </button>
        )}
        <button
          type="button"
          onClick={submit}
          disabled={!licenseKey.trim() || setKeyMutation.isPending}
          className="px-3 py-1.5 text-xs rounded bg-brand-600 hover:bg-brand-500 text-white disabled:opacity-40 transition-colors"
        >
          {setKeyMutation.isPending ? 'Checking…' : submitLabel}
        </button>
      </div>
    </div>
  );
}
