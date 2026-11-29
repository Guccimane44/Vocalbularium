import type { DeckColour, InterfaceLanguage } from '@vocabularium/contracts';
import type { ModuleInstance } from '@vocabularium/domain/modules';

export type DeckRow = Readonly<{ id: string; name: string; view: 'default'; colour: DeckColour | null; ordinal: number }>;
export type DeckModuleRow = Readonly<{ id: string; deck_id: string; position: number; type: string; facets: string[] }>;
export type AccountRow = Readonly<{ id: 1; default_deck_id: string; language: InterfaceLanguage }>;
export type InstallationRow = Readonly<{ id: string; epoch: number; session_id: string }>;
export type PageRow = Readonly<{
  id: string;
  deck_id: string;
  selected_text: string | null;
  created_at: string;
  main_key_sort_key: Buffer;
}>;
type ComponentStatus = 'loading' | 'completed' | 'failed' | null;
export type ComponentRow = Readonly<{
  page_id: string;
  id: string;
  module_instance_id: string;
  module_type: string;
  position: number;
  content: string;
  status: ComponentStatus;
  attempt_id: string | null;
  facets: string[];
  generation: string | null;
}>;
export type AttemptRow = Readonly<{
  id: string;
  page_id: string;
  component_id: string;
  run_id: string;
  installation_id: string;
  session_id: string;
  epoch: number;
  module: string;
  state: 'loading' | 'completed' | 'failed';
  result: string | null;
}>;
export type ReceiptRow = Readonly<{
  sequence: number;
  operation_id: string;
  fingerprint: string;
  result: string;
}>;

// A page summary as read for a list (D05): the page, its main key, its status
// and each component's family mark.
export type PageSummaryRow = PageRow & Readonly<{
  main_key: string | null;
  status: ComponentStatus;
  modules: readonly Readonly<{ type: string; status: ComponentStatus; filled: boolean; content: string | null }>[] | null;
}>;

// The module an attempt generates (D08): the parent instance and the facets it
// had when the attempt started. A facet's own Retry (0.7.3) also records that
// facet and how to put the component back if it fails. A card's Retry starts
// over (D28); an attempt recorded before 0.16.3 may still name a `previous`,
// which is ignored.
export type AttemptModule = ModuleInstance & Readonly<{
  retry?: string;
  prior?: Readonly<{ status: ComponentStatus; waiting: boolean }>;
}>;
// The model and prompt version that produced a part of a component (D11).
// From 0.14.0 a spoken part's entry adds the speech model and voice that spoke it (D24).
// `sources`: the pages a part was written from (D385), for its credit links.
export type GenerationEntry = Readonly<{ model: string | null; prompt: string; sources?: readonly string[]; speech?: Readonly<{ model: string | null; voice: string | null }> }>;
// What an attempt reports: one model and prompt for every part it wrote, and the sources of each assisted part.
export type AttemptGeneration = Readonly<{ model: string | null; prompt: string; sources?: Readonly<Record<string, readonly string[]>> }>;
export type GenerationRecord = Readonly<Record<string, GenerationEntry>>;
// A provider result staged on its attempt, structured content when it succeeded (D09).
export type AttemptResult = Readonly<{ ok: boolean; content?: unknown; generation?: AttemptGeneration }>;
export type Attempt = Omit<AttemptRow, 'module' | 'result'> & Readonly<{ module: AttemptModule; result: AttemptResult | null }>;
// One clip of a spoken part (D24), by its component, part and line.
export type ClipKey = Readonly<{ pageId: string; componentId: string; part: string; line: number }>;
type ClipState = 'waiting' | 'generating' | 'ready' | 'failed';
export type ClipRow = Readonly<{ component_id: string; part: string; line: number; state: ClipState; error: string | null; duration_ms: number | null }>;
// A reported problem (D336); `builds`, `page` and `logs` are JSON.
export type ReportRow = Readonly<{
  id: string; created_at: string; text: string; screen: string;
  page_id: string | null; component_id: string | null; module_type: string | null;
  builds: string; page: string | null; logs: string | null; issue: number | null;
}>;
