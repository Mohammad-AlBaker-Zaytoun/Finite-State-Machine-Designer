import {
  fileName, fromJson, LARGEST_FILE, shareLink, toJson, toPng, toSvg, toTex, type Sheet,
} from '../core';
import { byId, html } from './dom';
import type { Editor } from './editor';
import type { Tape } from './tape';

const NO_PICTURE = 'This browser could not make the picture. Try SVG.';

function download(name: string, content: Blob): void {
  const url = URL.createObjectURL(content);
  const link = html('a', { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => { URL.revokeObjectURL(url); }, 4000);
}

let fontRule: Promise<string> | null = null;

/** The drafting letters as a data URL, so an exported drawing looks the same anywhere. */
function embeddedFont(): Promise<string> {
  fontRule ??= fetch('/fonts/lamp-lettering-regular.woff2')
    .then((response) => {
      if (!response.ok) throw new Error(response.statusText);
      return response.arrayBuffer();
    })
    .then((data) => {
      const text = Array.from(new Uint8Array(data), (byte) => String.fromCharCode(byte)).join('');
      return `@font-face{font-family:"Lamp Lettering";src:url(data:font/woff2;base64,${btoa(text)}) format("woff2")}`;
    })
    .catch(() => {
      fontRule = null;
      return '';
    });
  return fontRule;
}

/** The Save or open menu. */
export class Files {
  constructor(
    private readonly editor: Editor,
    private readonly tape: Tape,
    private readonly open: (sheet: Sheet) => void,
    private readonly closeMenus: () => boolean,
  ) {
    for (const item of document.querySelectorAll<HTMLButtonElement>('[data-out]')) {
      item.addEventListener('click', () => {
        this.closeMenus();
        void this.run(item.dataset.out ?? '');
      });
    }
    const input = byId('file', HTMLInputElement);
    input.addEventListener('change', () => {
      const [file] = input.files ?? [];
      input.value = '';
      if (file) void this.read(file);
    });
  }

  private async run(kind: string): Promise<void> {
    const { editor, tape } = this;
    const { machine } = editor;
    const name = fileName(machine);
    if (kind === 'open') byId('file', HTMLInputElement).click();
    else if (kind === 'json') download(`${name}.json`, new Blob([toJson(machine, tape.word)], { type: 'application/json' }));
    else if (kind === 'link') await this.copyLink();
    else if (!machine.states.length) editor.say('Nothing drawn yet.');
    else if (kind === 'tex') download(`${name}.tex`, new Blob([toTex(machine) ?? ''], { type: 'text/plain' }));
    else await this.savePicture(kind, name);
  }

  private async savePicture(kind: string, name: string): Promise<void> {
    const drawing = toSvg(this.editor.machine, await embeddedFont());
    if (!drawing) return;
    if (kind === 'svg') {
      download(`${name}.svg`, new Blob([drawing.svg], { type: 'image/svg+xml' }));
      return;
    }
    const picture = await toPng(drawing).catch(() => null);
    if (picture) download(`${name}.png`, picture);
    else this.editor.say(NO_PICTURE);
  }

  private async copyLink(): Promise<void> {
    const hash = shareLink(this.editor.machine, this.tape.word);
    if (!hash) {
      this.editor.say('This machine is too large for a link. Save it as a machine file and send that.');
      return;
    }
    const link = location.href.split('#', 1).join('') + hash;
    try {
      await navigator.clipboard.writeText(link);
      this.editor.say('Link copied. It holds the whole machine.');
    } catch {
      history.replaceState(null, '', hash);
      this.editor.say('Copying is blocked here. The link is in the address bar.');
    }
  }

  private async read(file: File): Promise<void> {
    const sheet = file.size > LARGEST_FILE ? null : fromJson(await file.text().catch(() => ''));
    if (!sheet) {
      this.editor.say('That file is not a machine saved from here.');
      return;
    }
    this.open(sheet);
    this.editor.say('Machine opened. Undo brings the old one back.');
  }
}
