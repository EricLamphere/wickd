import { useEffect, useState, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { api, type GlobalProfileDto } from '../lib/api';
import { applyTheme, getThemePreference } from '../lib/useTheme';
import { parseThemePreference, type ThemePreference } from '../lib/themePreference';
import { GlobalEnvVarsSection } from './GlobalEnvVarsSection';
import { GlobalSettingsTab } from './GlobalSettingsTab';
import { SubscriptionSection } from './SubscriptionSection';
import { alertError, confirmDialog } from '../lib/dialogs';

type ModalTab = 'settings' | 'profiles' | 'requirements' | 'theme' | 'subscription';

export function GlobalSettingsModal({ onClose, initialTab = 'settings' }: { onClose: () => void; initialTab?: ModalTab }) {
  const [activeTab, setActiveTab] = useState<ModalTab>(initialTab);

  // Inline edit inputs stop propagation of their own Escape (cancel edit), so this only fires otherwise
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const tabs: { id: ModalTab; label: string }[] = [
    { id: 'settings', label: 'Settings' },
    { id: 'profiles', label: 'Profiles' },
    { id: 'requirements', label: 'Requirements.txt' },
    { id: 'theme', label: 'Theme' },
    { id: 'subscription', label: 'Subscription' },
  ];

  // top pinned just under the app header (h-12): content changes only move the bottom edge
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-14 pb-4 bg-black/60" onClick={onClose}>
      <div
        className="bg-surface-panel border border-gray-700 rounded-lg shadow-2xl w-[1200px] max-w-[calc(100vw-2rem)] max-h-full flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-800 shrink-0">
          <h2 className="text-sm font-semibold text-gray-200">Global Settings</h2>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-300 text-sm">✕</button>
        </div>

        {/* Tab bar */}
        <div className="flex border-b border-gray-800 shrink-0">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`px-5 py-2.5 text-sm font-medium transition-colors relative ${
                activeTab === t.id ? 'text-brand-300' : 'text-gray-500 hover:text-gray-300'
              }`}
            >
              {t.label}
              {activeTab === t.id && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-400 rounded-t" />
              )}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-auto p-5">
          {activeTab === 'settings' && <GlobalSettingsTab />}
          {activeTab === 'profiles' && (
            <div className="flex flex-col gap-8">
              <GlobalEnvVarsSection />
              <GlobalProfilesSection />
            </div>
          )}
          {activeTab === 'requirements' && <RequirementsTab />}
          {activeTab === 'theme' && <ThemeTab />}
          {activeTab === 'subscription' && <SubscriptionSection />}
        </div>

        <div className="flex justify-end px-5 py-4 border-t border-gray-800 shrink-0">
          <button
            onClick={onClose}
            className="px-3 py-1.5 text-xs rounded bg-surface-elevated hover:bg-gray-700 text-gray-300 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

// ---- Requirements Tab ----

function RequirementsTab() {
  const qc = useQueryClient();
  const { data: appSettings } = useQuery({
    queryKey: ['app-settings'],
    queryFn: () => api.settings.get(),
  });

  const { data, error, isLoading } = useQuery({
    queryKey: ['requirements-file'],
    queryFn: () => api.requirementsFile.get(),
    retry: false,
    enabled: !!appSettings?.global_requirements_path,
  });

  const [editContent, setEditContent] = useState('');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const content = data?.content ?? '';

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.requirementsFile.put(editContent);
      qc.invalidateQueries({ queryKey: ['requirements-file'] });
      qc.invalidateQueries({ queryKey: ['dbt-core-status'] });
      setEditing(false);
    } catch (e) {
      alertError(e);
    } finally {
      setSaving(false);
    }
  };

  if (!appSettings?.global_requirements_path) {
    return (
      <div className="flex items-center justify-center py-16">
        <p className="text-sm text-gray-500">WICKD_GLOBAL_REQUIREMENTS_PATH variable has not been set</p>
      </div>
    );
  }

  if (isLoading) {
    return <p className="text-sm text-gray-600 py-4">Loading…</p>;
  }

  if (error) {
    return (
      <div className="flex items-center justify-center py-16">
        <p className="text-sm text-gray-500">File not found at the path specified in the WICKD_GLOBAL_REQUIREMENTS_PATH variable</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-0.5">Requirements.txt</h3>
          <p className="text-xs text-gray-500">{appSettings.global_requirements_path}</p>
        </div>
        {!editing && (
          <button
            onClick={() => { setEditContent(content); setEditing(true); }}
            className="px-3 py-1.5 text-xs rounded bg-surface-elevated hover:bg-gray-700 text-gray-300 transition-colors"
          >
            Edit
          </button>
        )}
      </div>

      {editing ? (
        <>
          <textarea
            value={editContent}
            onChange={(e) => setEditContent(e.target.value)}
            rows={20}
            className="w-full bg-surface-elevated border border-gray-700 rounded px-3 py-2 text-xs text-gray-100 font-mono focus:outline-none focus:ring-1 focus:ring-brand-500 resize-y"
          />
          <div className="flex gap-2 justify-end">
            <button
              onClick={() => setEditing(false)}
              className="px-3 py-1.5 text-xs rounded bg-surface-elevated hover:bg-gray-700 text-gray-300 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-3 py-1.5 text-xs rounded bg-brand-600 hover:bg-brand-500 text-white disabled:opacity-40 transition-colors"
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </>
      ) : (
        <pre className="bg-surface-elevated border border-gray-800 rounded p-3 text-xs text-gray-300 font-mono whitespace-pre-wrap overflow-auto max-h-[50vh]">
          {content || <span className="text-gray-600 italic">Empty file</span>}
        </pre>
      )}
    </div>
  );
}

// ---- Theme Tab ----

function ThemeTab() {
  const qc = useQueryClient();
  const { data: appSettings } = useQuery({
    queryKey: ['app-settings'],
    queryFn: () => api.settings.get(),
  });

  const currentTheme = parseThemePreference(appSettings?.theme) ?? getThemePreference();

  const handleThemeSelect = async (theme: ThemePreference) => {
    applyTheme(theme);
    try {
      await api.settings.update({ theme });
      qc.invalidateQueries({ queryKey: ['app-settings'] });
    } catch (e) {
      // Non-fatal — theme is applied locally even if save fails
      console.error('Failed to save theme', e);
    }
  };

  const themes: { id: ThemePreference; label: string; description: string }[] = [
    { id: 'system', label: 'System', description: 'Matches your operating system, switching between light and dark with it' },
    { id: 'dark', label: 'Dark', description: 'Dark background, low eye strain in dim environments' },
    { id: 'light', label: 'Light', description: 'Light background, high contrast in bright environments' },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Theme</h3>
        <p className="text-xs text-gray-500 mb-4">Choose the application color scheme.</p>
      </div>
      <div className="flex gap-4">
        {themes.map((t) => {
          const isActive = currentTheme === t.id;
          return (
            <button
              key={t.id}
              onClick={() => handleThemeSelect(t.id)}
              className={`flex flex-col items-start gap-2 p-4 rounded-lg border-2 transition-all w-48 text-left ${
                isActive
                  ? 'border-brand-500 bg-brand-900/20'
                  : 'border-gray-700 bg-surface-elevated hover:border-gray-600'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="text-sm font-medium text-gray-200">{t.label}</span>
                {isActive && <Check className="w-4 h-4 text-brand-400" />}
              </div>
              <span className="text-xs text-gray-500">{t.description}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---- Global Profiles Section ----

function GlobalProfilesSection() {
  const qc = useQueryClient();
  const { data: profiles = [] } = useQuery({
    queryKey: ['global-profiles'],
    queryFn: () => api.globalProfiles.list(),
  });

  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name) return;
    setCreating(true);
    try {
      await api.globalProfiles.create(name);
      setNewName('');
      qc.invalidateQueries({ queryKey: ['global-profiles'] });
    } catch (e) {
      alertError(e);
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (profile: GlobalProfileDto) => {
    if (!await confirmDialog(`Delete global profile '${profile.name}'?`, { confirmLabel: 'Delete', danger: true })) return;
    try {
      await api.globalProfiles.delete(profile.id);
      qc.invalidateQueries({ queryKey: ['global-profiles'] });
    } catch (e) {
      alertError(e);
    }
  };

  const toggleExpand = (id: number) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="flex flex-col gap-3">
      <div>
        <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Global Profiles</h3>
        <p className="text-xs text-gray-500">Reusable env var sets. Activate a profile per project from the Environment page or the header dropdown. A profile's variables override the global ones above.</p>
      </div>

      <div className="flex flex-col gap-2">
        {profiles.map((profile) => (
          <GlobalProfileCard
            key={profile.id}
            profile={profile}
            expanded={expanded.has(profile.id)}
            onToggle={() => toggleExpand(profile.id)}
            onDelete={() => handleDelete(profile)}
          />
        ))}
        {profiles.length === 0 && (
          <p className="text-xs text-gray-600 italic">No global profiles yet.</p>
        )}
      </div>

      <div className="flex items-center gap-2">
        <input
          placeholder="New profile name…"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') handleCreate(); }}
          className="flex-1 bg-surface-elevated border border-gray-700 rounded px-2 py-1.5 text-xs text-gray-100 focus:outline-none focus:ring-1 focus:ring-brand-500"
        />
        <button
          onClick={handleCreate}
          disabled={creating || !newName.trim()}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded bg-brand-600 hover:bg-brand-500 text-white disabled:opacity-40 transition-colors shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Create
        </button>
      </div>
    </div>
  );
}

interface GlobalProfileCardProps {
  profile: GlobalProfileDto;
  expanded: boolean;
  onToggle: () => void;
  onDelete: () => void;
}

function GlobalProfileCard({ profile, expanded, onToggle, onDelete }: GlobalProfileCardProps) {
  const qc = useQueryClient();
  const [newKey, setNewKey] = useState('');
  const [newValue, setNewValue] = useState('');
  const [savingVar, setSavingVar] = useState(false);
  const newKeyRef = useRef<HTMLInputElement>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');

  const handleAddVar = async () => {
    const key = newKey.trim();
    if (!key) return;
    setSavingVar(true);
    try {
      await api.globalProfiles.setVar(profile.id, key, newValue);
      setNewKey('');
      setNewValue('');
      qc.invalidateQueries({ queryKey: ['global-profiles'] });
      newKeyRef.current?.focus();
    } catch (e) {
      alertError(e);
    } finally {
      setSavingVar(false);
    }
  };

  const handleEditSave = async (key: string) => {
    try {
      await api.globalProfiles.setVar(profile.id, key, editValue);
      setEditingKey(null);
      qc.invalidateQueries({ queryKey: ['global-profiles'] });
    } catch (e) {
      alertError(e);
    }
  };

  const handleDeleteVar = async (key: string) => {
    try {
      await api.globalProfiles.deleteVar(profile.id, key);
      qc.invalidateQueries({ queryKey: ['global-profiles'] });
    } catch (e) {
      alertError(e);
    }
  };

  return (
    <div className="border border-gray-800 rounded-lg overflow-hidden">
      <div className="flex items-center gap-3 px-3 py-2.5 bg-surface-panel">
        <button onClick={onToggle} className="text-gray-600 hover:text-gray-400 shrink-0">
          {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </button>
        <span className="flex-1 text-sm text-gray-200 font-medium">{profile.name}</span>
        <span className="text-xs text-gray-600">{profile.vars.length} var{profile.vars.length !== 1 ? 's' : ''}</span>
        <button onClick={onDelete} className="text-gray-600 hover:text-red-400 p-1 shrink-0">
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {expanded && (
        <div className="bg-surface-app border-t border-gray-800 p-3 flex flex-col gap-2">
          {profile.vars.length === 0 && (
            <p className="text-xs text-gray-600 italic">No variables.</p>
          )}
          {profile.vars.map((v) => (
            <div key={v.key} className="flex items-center gap-2 text-xs">
              <span className="font-mono text-brand-300 w-36 shrink-0 truncate">{v.key}</span>
              <span className="text-gray-600">=</span>
              {editingKey === v.key ? (
                <>
                  <input
                    autoFocus
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleEditSave(v.key);
                      if (e.key === 'Escape') { e.stopPropagation(); setEditingKey(null); }
                    }}
                    className="flex-1 bg-surface-elevated border border-brand-500 rounded px-2 py-0.5 text-gray-100 font-mono focus:outline-none"
                  />
                  <button onClick={() => handleEditSave(v.key)} className="text-brand-400 hover:text-brand-300 p-1">
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button onClick={() => setEditingKey(null)} className="text-gray-600 hover:text-gray-400 p-1">✕</button>
                </>
              ) : (
                <>
                  <span
                    className="flex-1 font-mono text-gray-300 truncate cursor-pointer hover:text-gray-100"
                    onClick={() => { setEditingKey(v.key); setEditValue(v.value); }}
                  >
                    {v.value || <span className="text-gray-600 italic">empty</span>}
                  </span>
                  <button onClick={() => handleDeleteVar(v.key)} className="text-gray-600 hover:text-red-400 p-1 shrink-0">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          ))}

          <div className="flex items-center gap-2 mt-1">
            <input
              ref={newKeyRef}
              placeholder="KEY"
              value={newKey}
              onChange={(e) => setNewKey(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleAddVar(); }}
              className="w-36 bg-surface-elevated border border-gray-700 rounded px-2 py-1 text-xs text-gray-100 font-mono focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
            <span className="text-gray-600 text-xs">=</span>
            <input
              placeholder="value"
              value={newValue}
              onChange={(e) => setNewValue(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleAddVar(); }}
              className="flex-1 bg-surface-elevated border border-gray-700 rounded px-2 py-1 text-xs text-gray-100 font-mono focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
            <button
              onClick={handleAddVar}
              disabled={savingVar || !newKey.trim()}
              className="px-2.5 py-1 text-xs rounded bg-surface-elevated hover:bg-gray-700 text-gray-300 border border-gray-700 disabled:opacity-40 transition-colors shrink-0"
            >
              Add
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
