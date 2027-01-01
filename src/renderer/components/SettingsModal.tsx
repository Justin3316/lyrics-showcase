import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { FingerprintConfig } from '../../shared/types';
import { useLyricsStore } from '../state/useLyricsStore';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ open, onClose }) => {
  const settings = useLyricsStore((s) => s.settings);
  const updateFingerprintConfig = useLyricsStore((s) => s.updateFingerprintConfig);

  const [provider, setProvider] = useState<FingerprintConfig['provider']>(
    settings.fingerprint.provider,
  );
  const [auddToken, setAuddToken] = useState(settings.fingerprint.auddApiToken ?? '');
  const [acrHost, setAcrHost] = useState(settings.fingerprint.acrHost ?? '');
  const [acrKey, setAcrKey] = useState(settings.fingerprint.acrAccessKey ?? '');
  const [acrSecret, setAcrSecret] = useState(settings.fingerprint.acrAccessSecret ?? '');
  const [durationSec, setDurationSec] = useState(
    Math.round((settings.fingerprint.captureDurationMs || 5000) / 1000),
  );

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateFingerprintConfig({
      provider,
      auddApiToken: auddToken.trim() || undefined,
      acrHost: acrHost.trim() || undefined,
      acrAccessKey: acrKey.trim() || undefined,
      acrAccessSecret: acrSecret.trim() || undefined,
      captureDurationMs: Math.max(4, Math.min(6, durationSec)) * 1000,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-zinc-900 border border-white/15 shadow-2xl overflow-hidden text-white">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="text-base font-bold">音訊指紋辨識與快捷鍵設定</h2>
            <p className="text-xs text-white/55 mt-0.5">
              當 OS Media Session 讀不到曲目資訊時的備援辨識設定
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/60 hover:bg-white/10 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="p-6 space-y-4 text-sm">
          <div>
            <label className="block text-xs font-medium text-white/75 mb-1.5">
              辨識服務提供者 (Fallback Provider)
            </label>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as FingerprintConfig['provider'])}
              className="w-full rounded-lg bg-zinc-950 border border-white/15 px-3 py-2 text-white focus:outline-none focus:border-violet-400"
            >
              <option value="none">停用（僅使用 OS Media Session）</option>
              <option value="audd">AudD API (api.audd.io)</option>
              <option value="acrcloud">ACRCloud Identify v1</option>
            </select>
          </div>

          {provider === 'audd' && (
            <div>
              <label className="block text-xs font-medium text-white/75 mb-1.5">
                AudD API Token
              </label>
              <input
                type="password"
                value={auddToken}
                onChange={(e) => setAuddToken(e.target.value)}
                placeholder="輸入 AudD api_token（或設定 AUDD_API_TOKEN 環境變數）"
                className="w-full rounded-lg bg-zinc-950 border border-white/15 px-3 py-2 text-white focus:outline-none focus:border-violet-400"
              />
            </div>
          )}

          {provider === 'acrcloud' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1">
                  ACRCloud Host
                </label>
                <input
                  type="text"
                  value={acrHost}
                  onChange={(e) => setAcrHost(e.target.value)}
                  placeholder="identify-ap-southeast-1.acrcloud.com"
                  className="w-full rounded-lg bg-zinc-950 border border-white/15 px-3 py-2 text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-white/75 mb-1">
                    Access Key
                  </label>
                  <input
                    type="text"
                    value={acrKey}
                    onChange={(e) => setAcrKey(e.target.value)}
                    className="w-full rounded-lg bg-zinc-950 border border-white/15 px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-white/75 mb-1">
                    Access Secret
                  </label>
                  <input
                    type="password"
                    value={acrSecret}
                    onChange={(e) => setAcrSecret(e.target.value)}
                    className="w-full rounded-lg bg-zinc-950 border border-white/15 px-3 py-2 text-white"
                  />
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-white/75 mb-1.5">
              取樣秒數：{durationSec} 秒（建議 4–6 秒）
            </label>
            <input
              type="range"
              min={4}
              max={6}
              value={durationSec}
              onChange={(e) => setDurationSec(Number(e.target.value))}
              className="w-full accent-violet-400"
            />
          </div>

          <div className="rounded-xl bg-white/5 border border-white/10 p-3.5 text-xs text-white/70 space-y-1">
            <div className="font-semibold text-white/90 mb-1">快捷鍵總覽</div>
            <div>
              <kbd className="px-1.5 py-0.5 rounded bg-white/15 font-mono">[</kbd> /{' '}
              <kbd className="px-1.5 py-0.5 rounded bg-white/15 font-mono">]</kbd> ：微調歌詞偏移
              ±100ms（全域快捷鍵支援 <span className="font-mono">Ctrl+Shift+[ / ]</span>）
            </div>
            <div>
              <kbd className="px-1.5 py-0.5 rounded bg-white/15 font-mono">\</kbd> ：重設目前曲目偏移為 0ms
            </div>
            <div>
              <kbd className="px-1.5 py-0.5 rounded bg-white/15 font-mono">1</kbd>{' '}
              <kbd className="px-1.5 py-0.5 rounded bg-white/15 font-mono">2</kbd>{' '}
              <kbd className="px-1.5 py-0.5 rounded bg-white/15 font-mono">3</kbd> ：快速切換三款主題
            </div>
            <div>
              <kbd className="px-1.5 py-0.5 rounded bg-white/15 font-mono">O</kbd> ：切換透明置頂 Overlay 模式
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-white/5 hover:bg-white/10 text-white/80"
            >
              取消
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-violet-500 hover:bg-violet-400 text-white"
            >
              儲存設定
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
