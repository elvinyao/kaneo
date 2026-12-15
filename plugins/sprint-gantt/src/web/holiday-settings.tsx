import {
  type SettingsPanelProps,
  useKaneoApi,
  usePluginApi,
  useT,
  useToast,
} from "@kaneo/plugin-sdk/web";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarSync, Trash2, Upload } from "lucide-react";
import { type ChangeEvent, type FormEvent, useRef, useState } from "react";
import {
  HOLIDAY_SETS,
  type Holiday,
  type HolidaySet,
  type Holidays,
} from "../shared/plan.js";
import { decodeCsv, parseHolidayCsv } from "./holiday-csv.js";
import { JP_HOLIDAYS } from "./jp-holidays.js";
import { holidaysKey, root } from "./use-gantt-data.js";

type Capabilities = { manageSettings: boolean };

// Workspace settings: statutory and company holidays, used by every gantt.
export function HolidaySettings({ workspaceId }: SettingsPanelProps) {
  const t = useT();
  const toast = useToast();
  const api = usePluginApi();
  const kaneo = useKaneoApi();
  const queryClient = useQueryClient();
  const file = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState({ date: "", name: "" });
  const [importing, setImporting] = useState(false);

  const holidays = useQuery({
    queryKey: holidaysKey(workspaceId),
    queryFn: () => api.get<Holidays>(`/workspaces/${workspaceId}/holidays`),
  });
  const capabilities = useQuery({
    queryKey: [...root, "capabilities", workspaceId],
    queryFn: () =>
      kaneo.get<Capabilities>(`/workspace/${workspaceId}/capabilities`),
  });
  const canManage = capabilities.data?.manageSettings ?? false;
  const lists = holidays.data ?? { statutory: [], company: [] };

  const save = async (set: HolidaySet, list: Holiday[]) => {
    try {
      await api.put(`/workspaces/${workspaceId}/holidays/${set}`, {
        holidays: list,
      });
      await queryClient.invalidateQueries({
        queryKey: holidaysKey(workspaceId),
      });
      return true;
    } catch {
      toast.error(t("error.save"));
      return false;
    }
  };

  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    const parsed = parseHolidayCsv(decodeCsv(await picked.arrayBuffer()));
    if (!parsed) {
      toast.error(t("settings.badCsv"));
      return;
    }
    if (await save(parsed.set, parsed.holidays)) {
      toast.success(
        t("settings.uploaded", {
          count: parsed.holidays.length,
          set: t(`settings.${parsed.set}`),
        }),
      );
    }
  };

  const importGoogle = async () => {
    setImporting(true);
    try {
      const saved = await api.post<Holidays>(
        `/workspaces/${workspaceId}/holidays/statutory/sync`,
        { source: "google" },
      );
      queryClient.setQueryData(holidaysKey(workspaceId), saved);
      toast.success(t("settings.imported", { count: saved.statutory.length }));
    } catch {
      toast.error(t("settings.importFailed"));
    } finally {
      setImporting(false);
    }
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const rest = lists.company.filter((h) => h.date !== draft.date);
    const name = draft.name.trim() || t("settings.companyDay");
    if (await save("company", [...rest, { date: draft.date, name }])) {
      setDraft({ date: "", name: "" });
    }
  };

  return (
    <div className="ksg-settings">
      {canManage && (
        <div className="ksg-row">
          <input
            ref={file}
            type="file"
            accept=".csv,text/csv"
            hidden
            onChange={(e) => void upload(e)}
          />
          <button
            type="button"
            className="ksg-button"
            onClick={() => file.current?.click()}
          >
            <Upload size={14} aria-hidden="true" /> {t("settings.upload")}
          </button>
          <button
            type="button"
            className="ksg-button"
            disabled={importing}
            onClick={() => void importGoogle()}
          >
            <CalendarSync size={14} aria-hidden="true" />{" "}
            {t("settings.importGoogle")}
          </button>
        </div>
      )}
      {HOLIDAY_SETS.map((set) => {
        const list = lists[set];
        // Public holidays also include the list built into the plugin; only
        // uploaded days can be removed.
        const uploaded = new Set(list.map((h) => h.date));
        const shown =
          set === "statutory"
            ? [
                ...list,
                ...JP_HOLIDAYS.filter(([d]) => !uploaded.has(d)).map(
                  ([date, name]) => ({ date, name }),
                ),
              ].sort((a, b) => a.date.localeCompare(b.date))
            : list;
        return (
          <section key={set} aria-label={t(`settings.${set}`)}>
            <h4 className="ksg-heading">
              {t(`settings.${set}`)}{" "}
              <span className="ksg-muted">{shown.length}</span>
            </h4>
            {set === "company" && canManage && (
              <form className="ksg-row" onSubmit={(e) => void add(e)}>
                <input
                  type="date"
                  className="ksg-input"
                  aria-label={t("settings.date")}
                  value={draft.date}
                  onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                  required
                />
                <input
                  className="ksg-input"
                  aria-label={t("settings.name")}
                  placeholder={t("settings.companyDay")}
                  value={draft.name}
                  maxLength={100}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
                <button type="submit" className="ksg-button">
                  {t("settings.add")}
                </button>
              </form>
            )}
            <ul className="ksg-list ksg-holidays">
              {shown.map((h) => (
                <li key={h.date} className="ksg-row">
                  <span className="ksg-date">{h.date}</span>
                  <span className="ksg-truncate">{h.name}</span>
                  {canManage && uploaded.has(h.date) && (
                    <button
                      type="button"
                      className="ksg-icon"
                      aria-label={t("settings.remove", { date: h.date })}
                      onClick={() =>
                        void save(
                          set,
                          list.filter((x) => x.date !== h.date),
                        )
                      }
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
