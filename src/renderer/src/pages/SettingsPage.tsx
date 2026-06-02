import { useEffect, useState } from "react";
import { RefreshCcw, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import type { Tag, TagCategory } from "@shared/db";
import { applyTheme, type AppSettings, loadSettings, saveSettings } from "@/lib/appSettings";
import { BROKER_PRESETS } from "@/lib/indiaProfile";

interface TagFormState {
  name: string;
  color: string;
  category: TagCategory;
}

const emptyTag: TagFormState = {
  name: "",
  color: "#14b8a6",
  category: "setup"
};

export function SettingsPage() {
  const { showToast } = useToast();
  const [settings, setSettings] = useState<AppSettings>(loadSettings);
  const [tags, setTags] = useState<Tag[]>([]);
  const [tagForm, setTagForm] = useState<TagFormState>(emptyTag);
  const [editingTagId, setEditingTagId] = useState<number | null>(null);
  const [actualDataFolder, setActualDataFolder] = useState<string>("");

  useEffect(() => {
    void Promise.all([window.tradelog.listTags().then(setTags), window.tradelog.getDataFolder().then(setActualDataFolder)]);
  }, []);

  useEffect(() => {
    saveSettings(settings);
    applyTheme(settings.theme);
  }, [settings]);

  async function submitTag(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = {
      name: tagForm.name.trim(),
      color: tagForm.color,
      category: tagForm.category
    };
    if (!payload.name) return;

    if (editingTagId === null) {
      await window.tradelog.createTag(payload);
      showToast({ title: "Tag added", type: "success" });
    } else {
      await window.tradelog.updateTag(editingTagId, payload);
      showToast({ title: "Tag updated", type: "success" });
    }

    setTags(await window.tradelog.listTags());
    setEditingTagId(null);
    setTagForm(emptyTag);
  }

  function resetPreferences() {
    localStorage.removeItem("tradelog:settings");
    const fresh = loadSettings();
    setSettings(fresh);
    applyTheme(fresh.theme);
    showToast({ title: "Settings reset to defaults", type: "success" });
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border bg-gradient-to-r from-slate-900 via-teal-900 to-cyan-900 p-5 text-white shadow-sm">
        <h1 className="text-3xl font-black tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-white/80">Refreshed settings for your current market-scoped trading workflow.</p>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Platform Preferences</CardTitle>
          <CardDescription>Theme and conversion settings used across dashboard, journal, and analytics.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label>Theme</Label>
            <select
              value={settings.theme}
              onChange={(event) => setSettings((prev) => ({ ...prev, theme: event.target.value as AppSettings["theme"] }))}
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
              <option value="system">System</option>
            </select>
          </div>

          <div className="space-y-2">
            <Label>Default Broker Preset</Label>
            <select
              value={settings.brokerPreset}
              onChange={(event) => setSettings((prev) => ({ ...prev, brokerPreset: event.target.value }))}
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
            >
              {BROKER_PRESETS.map((broker) => (
                <option key={broker.name} value={broker.name}>
                  {broker.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label>USD to INR Reference Rate</Label>
            <Input
              type="number"
              step="0.01"
              value={settings.usdInrRate}
              onChange={(event) => setSettings((prev) => ({ ...prev, usdInrRate: Number(event.target.value) || prev.usdInrRate }))}
            />
            <p className="text-xs text-muted-foreground">Used where INR equivalent is shown for global/crypto performance.</p>
          </div>

          <div className="space-y-2">
            <Label>Gold Market Default</Label>
            <div className="space-y-2 rounded-md border p-3">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="gold-market-default"
                  checked={settings.goldMarketDefault === "MCX_INR"}
                  onChange={() => setSettings((prev) => ({ ...prev, goldMarketDefault: "MCX_INR" }))}
                />
                <span>MCX INR</span>
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="gold-market-default"
                  checked={settings.goldMarketDefault === "GLOBAL_XAUUSD"}
                  onChange={() => setSettings((prev) => ({ ...prev, goldMarketDefault: "GLOBAL_XAUUSD" }))}
                />
                <span>Global XAUUSD</span>
              </label>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Market Scope Behavior</CardTitle>
          <CardDescription>This project now runs in strict market-mode separation.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">Launch-time market selection</Badge>
            <Badge variant="outline">Indian/Forex isolated routes</Badge>
            <Badge variant="outline">Past Trades screenshot gallery</Badge>
          </div>
          <p className="text-muted-foreground">Analytics, trades, journal, and past-trades views only use the currently selected market mode.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Data & Storage</CardTitle>
          <CardDescription>Current database path and your preferred folder shortcut.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="rounded-md border bg-muted/30 p-3 text-sm">
            <div className="font-semibold">Current Data Folder</div>
            <div className="text-muted-foreground">{actualDataFolder || "Loading..."}</div>
          </div>
          <div className="rounded-md border bg-muted/30 p-3 text-sm">
            <div className="font-semibold">Preferred Folder</div>
            <div className="text-muted-foreground">{settings.preferredDataFolder ?? "Not set"}</div>
          </div>
          <Button
            variant="outline"
            onClick={async () => {
              const picked = await window.tradelog.pickFolder();
              if (!picked) return;
              setSettings((prev) => ({ ...prev, preferredDataFolder: picked }));
              showToast({ title: "Preferred folder updated", type: "success" });
            }}
          >
            <Save className="mr-2 h-4 w-4" />
            Pick Preferred Folder
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Tag Studio</CardTitle>
          <CardDescription>Create setup, mistake, and emotion tags used in your trading workflow.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={submitTag} className="grid gap-3 rounded-xl border p-4 md:grid-cols-4">
            <div className="space-y-1">
              <Label>Name</Label>
              <Input value={tagForm.name} onChange={(event) => setTagForm((prev) => ({ ...prev, name: event.target.value }))} required />
            </div>
            <div className="space-y-1">
              <Label>Color</Label>
              <Input type="color" value={tagForm.color} onChange={(event) => setTagForm((prev) => ({ ...prev, color: event.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label>Category</Label>
              <select
                value={tagForm.category}
                onChange={(event) => setTagForm((prev) => ({ ...prev, category: event.target.value as TagCategory }))}
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="setup">setup</option>
                <option value="mistake">mistake</option>
                <option value="emotion">emotion</option>
              </select>
            </div>
            <div className="flex items-end gap-2">
              <Button type="submit">{editingTagId === null ? "Add Tag" : "Update Tag"}</Button>
              {editingTagId !== null ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setEditingTagId(null);
                    setTagForm(emptyTag);
                  }}
                >
                  Cancel
                </Button>
              ) : null}
            </div>
          </form>

          <div className="space-y-2">
            {tags.map((tag) => (
              <div key={tag.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
                <div className="flex items-center gap-3">
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: tag.color }} />
                  <div>
                    <div className="font-semibold">{tag.name}</div>
                    <div className="text-xs text-muted-foreground">{tag.category}</div>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingTagId(tag.id);
                      setTagForm({ name: tag.name, color: tag.color, category: tag.category });
                    }}
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      await window.tradelog.deleteTag(tag.id);
                      setTags(await window.tradelog.listTags());
                      showToast({ title: "Tag deleted", type: "success" });
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Reset Preferences</CardTitle>
          <CardDescription>Reset app settings UI preferences to default values.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={resetPreferences}>
            <RefreshCcw className="mr-2 h-4 w-4" />
            Reset Settings
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
