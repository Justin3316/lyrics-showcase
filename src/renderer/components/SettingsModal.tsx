import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { FingerprintConfig } from '../../shared/types';
import { useLyricsStore } from '../state/useLyricsStore';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ open, onClose }) => {
  const settings = useLyricsStore((s) => s.settings);
  const forceTraditional = useLyricsStore((s) => s.forceTraditional);
  const setForceTraditional = useLyricsStore((s) => s.setForceTraditional);
  const updateFingerprintConfig = useLyricsStore((s) => s.updateFingerprintConfig);

  const [provider, setProvider] = useState<FingerprintConfig['provider']>(
    settings.fingerprint.provider,
  );
  const [auddToken, setAuddToken] = useState(settings.fingerprint.auddApiToken ?? '');
  const [acrHost, setAcrHost] = useState(settings.fingerprint.acrHost ?? '');
  const [acrKey, setAcrKey] = useState(settings.fingerprint.acrAccessKey ?? '');
  const [acrSecret, setAcrSecret] = useState(settings.fingerprint.acrAccessSecret ?? '');
  const [autoFallback, setAutoFallback] = useState(Boolean(settings.fingerprint.autoFallback));
  const [durationSec, setDurationSec] = useState(
    Math.round((settings.fingerprint.captureDurationMs || 5000) / 1000),
  );
  const [forceTrad, setForceTrad] = useState(forceTraditional);

  useEffect(() => {
    if (!open) return;
    setProvider(settings.fingerprint.provider);
    setAuddToken(settings.fingerprint.auddApiToken ?? '');
    setAcrHost(settings.fingerprint.acrHost ?? '');
    setAcrKey(settings.fingerprint.acrAccessKey ?? '');
    setAcrSecret(settings.fingerprint.acrAccessSecret ?? '');
    setAutoFallback(Boolean(settings.fingerprint.autoFallback));
    setDurationSec(Math.round((settings.fingerprint.captureDurationMs || 5000) / 1000));
    setForceTrad(forceTraditional);
  }, [open, settings, forceTraditional]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await setForceTraditional(forceTrad);
    await updateFingerprintConfig({
      provider,
      auddApiToken: auddToken.trim() || undefined,
      acrHost: acrHost.trim() || undefined,
      acrAccessKey: acrKey.trim() || undefined,
      acrAccessSecret: acrSecret.trim() || undefined,
      autoFallback,
      captureDurationMs: Math.max(4, Math.min(6, durationSec)) * 1000,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg max-h-[86vh] flex flex-col rounded-2xl bg-[#111113] border border-white/[0.12] shadow-2xl overflow-hidden text-white">
        <div className="shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-white/[0.08]">
          <div>
            <h2 className="text-[15px] font-semibold tracking-tight">音訊指紋辨識與快捷鍵設定</h2>
            <p className="text-xs text-white/50 mt-0.5">
              當 OS Media Session 讀不到曲目資訊時的備援辨識設定
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-white/[0.05] border border-white/[0.1] text-white/75 hover:bg-white/[0.12] hover:text-white transition-colors"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>關閉</span>
          </button>
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5 text-sm">
          <div>
            <label className="block text-xs font-medium text-white/70 mb-1.5">
              辨識服務提供者 (Fallback Provider)
            </label>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as FingerprintConfig['provider'])}
              className="w-full rounded-lg bg-[#09090b] border border-white/[0.14] px-3 py-2 text-white focus:outline-none focus:border-white/40"
            >
              <option value="none">停用（僅使用 OS Media Session）</option>
              <option value="audd">AudD API (api.audd.io)</option>
              <option value="acrcloud">ACRCloud Identify v1</option>
            </select>
          </div>

          {provider === 'audd' && (
            <div>
              <label className="block text-xs font-medium text-white/70 mb-1.5">
                AudD API Token
              </label>
              <input
                type="password"
                value={auddToken}
                onChange={(e) => setAuddToken(e.target.value)}
                placeholder="輸入 AudD api_token（或設定 AUDD_API_TOKEN 環境變數）"
                className="w-full rounded-lg bg-[#09090b] border border-white/[0.14] px-3 py-2 text-white focus:outline-none focus:border-white/40"
              />
            </div>
          )}

          {provider === 'acrcloud' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-white/70 mb-1">
                  ACRCloud Host
                </label>
                <input
                  type="text"
                  value={acrHost}
                  onChange={(e) => setAcrHost(e.target.value)}
                  placeholder="identify-ap-southeast-1.acrcloud.com"
                  className="w-full rounded-lg bg-[#09090b] border border-white/[0.14] px-3 py-2 text-white focus:outline-none focus:border-white/40"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-white/70 mb-1">
                    Access Key
                  </label>
                  <input
                    type="text"
                    value={acrKey}
                    onChange={(e) => setAcrKey(e.target.value)}
                    className="w-full rounded-lg bg-[#09090b] border border-white/[0.14] px-3 py-2 text-white focus:outline-none focus:border-white/40"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-white/70 mb-1">
                    Access Secret
                  </label>
                  <input
                    type="password"
                    value={acrSecret}
                    onChange={(e) => setAcrSecret(e.target.value)}
                    className="w-full rounded-lg bg-[#09090b] border border-white/[0.14] px-3 py-2 text-white focus:outline-none focus:border-white/40"
                  />
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-white/70 mb-1.5 tabular-nums">
              取樣秒數：{durationSec} 秒（建議 4–6 秒，支援 Windows 系統音訊 Loopback，戴耳機也可辨識）
            </label>
            <input
              type="range"
              min={4}
              max={6}
              value={durationSec}
              onChange={(e) => setDurationSec(Number(e.target.value))}
              className="w-full accent-white"
            />
          </div>

          <label className="flex items-start gap-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={forceTrad}
              onChange={(e) => setForceTrad(e.target.checked)}
              className="mt-0.5 accent-white"
            />
            <span className="text-xs text-white/80 leading-relaxed">
              <strong className="text-white block">強制繁體歌詞（香港繁體標準）</strong>
              將混入的簡體歌詞以詞彙級轉換為香港繁體（正確區分「小丑」與「很醜」），同時保留原本已是台灣／香港繁體的字形。
            </span>
          </label>

          <label className="flex items-start gap-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={autoFallback}
              onChange={(e) => setAutoFallback(e.target.checked)}
              className="mt-0.5 accent-white"
            />
            <span className="text-xs text-white/80 leading-relaxed">
              <strong className="text-white block">MV 自動校準偏移（SponsorBlock + 音訊指紋）</strong>
              播放 YouTube MV 時優先自動套用免費 SponsorBlock 非音樂片段扣除；若查無片段且偵測到 MV 曲長差異，自動擷取系統音訊計算並記憶 <code className="font-mono">offset_ms</code>。
            </span>
          </label>

          <div className="rounded-xl bg-white/[0.04] border border-white/[0.08] p-3.5 text-xs text-white/70 space-y-1.5">
            <div className="font-semibold text-white/90 mb-1">快捷鍵總覽</div>
            <div>
              <kbd className="px-1.5 py-0.5 rounded bg-white/15 font-medium">[</kbd> /{' '}
              <kbd className="px-1.5 py-0.5 rounded bg-white/15 font-medium">]</kbd> ：微調歌詞偏移
              ±100ms（按住 <kbd className="px-1.5 py-0.5 rounded bg-white/15 font-medium">Shift</kbd> 調整 ±1s；全域支援 <span>Ctrl+Shift+[ / ]</span>）
            </div>
            <div>
              <kbd className="px-1.5 py-0.5 rounded bg-white/15 font-medium">\</kbd> ：重設目前曲目偏移為 0ms
            </div>
            <div>
              <kbd className="px-1.5 py-0.5 rounded bg-white/15 font-mono">1</kbd>{' '}
              <kbd className="px-1.5 py-0.5 rounded bg-white/15 font-mono">2</kbd> ：快速切換 Gallery Serif / Swiss Kinetic
            </div>
            <div>
              <kbd className="px-1.5 py-0.5 rounded bg-white/15 font-mono">V</kbd> ：切換直書排版（`writing-mode: vertical-rl`，適用於 Gallery Serif 中日文歌詞）
            </div>
            <div>
              <kbd className="px-1.5 py-0.5 rounded bg-white/15 font-medium">F</kbd> /{' '}
              <kbd className="px-1.5 py-0.5 rounded bg-white/15 font-medium">F11</kbd> ：切換全螢幕顯示（按 Esc 可退出）
            </div>
            <div>
              <kbd className="px-1.5 py-0.5 rounded bg-white/15 font-medium">O</kbd> ：切換透明置頂模式
            </div>
          </div>

          </div>

          <div className="shrink-0 flex justify-end gap-2 px-5 py-3.5 border-t border-white/[0.08] bg-[#111113]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-white/[0.06] border border-white/[0.1] hover:bg-white/[0.12] text-white/85 transition-colors"
            >
              取消
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-white hover:bg-neutral-200 text-neutral-950 transition-colors"
            >
              儲存設定
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
