/**
 * The explorer's setting selector: an `<sl-select>` whose first option is "not set" (`UNSET`),
 * marked `data-setting=<setting>`. The shell's selectors (theme, layout …) and the ASCII tab's
 * (charset, padding) use it. A value outside `options` is ignored.
 */
import { html, nothing, type TemplateResult } from 'lit';
import { UNSET } from './settings.ts';

export interface SettingSelect {
  readonly setting: string;
  readonly value: string | undefined;
  readonly options: readonly string[];
  /** Shoelace's own label above the control; leave out when the caller draws one. */
  readonly label?: string;
  /** Optional hint displayed below the control. */
  readonly helpText?: string;
  /** The chosen value, `undefined` for "not set". */
  readonly onChange: (value: string | undefined) => void;
}

export function settingSelect(select: SettingSelect): TemplateResult {
  return html`<sl-select
    size="small"
    label=${select.label ?? nothing}
    help-text=${select.helpText ?? nothing}
    data-setting=${select.setting}
    value=${select.value ?? UNSET}
    @sl-change=${(e: Event) => {
      const value = (e.target as HTMLSelectElement).value;
      if (value !== UNSET && !select.options.includes(value)) return;
      select.onChange(value === UNSET ? undefined : value);
    }}
  >
    <sl-option value=${UNSET}>— not set —</sl-option>
    ${select.options.map((o) => html`<sl-option value=${o}>${o}</sl-option>`)}
  </sl-select>`;
}
