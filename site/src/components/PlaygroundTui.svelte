<script lang="ts">
  import type { Lang } from '../lib/i18n';

  interface Props {
    lang?: Lang;
  }

  let { lang = 'en' }: Props = $props();

  type Tone = 'cmd' | 'out' | 'dim' | 'ok' | 'accent';
  interface Line {
    tone: Tone;
    text: string;
    tail?: string;
  }
  interface Tab {
    id: string;
    label: string;
    agent: string;
    lines: Line[];
    status: { key: 'context' | 'diff' | 'checks' | 'findings'; value: string; tone: 'ok' | 'warn' }[];
  }

  // Language-neutral terminal content. Every command below is a real
  // `vibecrafted` launcher form; output lines are an illustrative transcript.
  const TABS: Tab[] = [
    {
      id: 'init',
      label: 'init',
      agent: 'claude',
      lines: [
        { tone: 'cmd', text: 'vibecrafted init claude' },
        { tone: 'dim', text: '→ map repo structure        loctree' },
        { tone: 'dim', text: '→ recover recent intent     aicx' },
        { tone: 'dim', text: '→ check git state           clean · develop' },
        { tone: 'ok', text: '✓ context ready before the first edit' },
      ],
      status: [{ key: 'context', value: 'ready', tone: 'ok' }],
    },
    {
      id: 'implement',
      label: 'implement',
      agent: 'codex',
      lines: [
        { tone: 'cmd', text: 'vibecrafted implement codex --prompt "Add rate limiting" --worktree' },
        { tone: 'dim', text: '→ isolated worktree on a fresh branch' },
        { tone: 'dim', text: '→ cut, test, follow-up, converge' },
        { tone: 'out', text: '  src/api/limits.ts       ', tail: '+64' },
        { tone: 'out', text: '  src/api/limits.test.ts  ', tail: '+41' },
        { tone: 'ok', text: '✓ report written · commit on branch · nothing merged' },
      ],
      status: [
        { key: 'diff', value: '+105 −0', tone: 'ok' },
        { key: 'checks', value: '3/3', tone: 'ok' },
      ],
    },
    {
      id: 'review',
      label: 'review',
      agent: 'claude',
      lines: [
        { tone: 'cmd', text: 'vibecrafted review claude --prompt "Review the rate limiter"' },
        { tone: 'dim', text: '→ read the diff against the plan' },
        { tone: 'accent', text: '! finding · limiter key ignores proxy headers' },
        { tone: 'ok', text: '✓ typecheck   ✓ unit tests   ✓ build' },
        { tone: 'ok', text: '✓ verdict ready · you decide what merges' },
      ],
      status: [
        { key: 'checks', value: '3/3', tone: 'ok' },
        { key: 'findings', value: '1', tone: 'warn' },
      ],
    },
  ];

  const COPY = {
    en: {
      tablist: 'Example terminal sessions',
      caption: 'Example session · runs on your machine',
      short: 'Example',
      context: 'context',
      diff: 'diff',
      checks: 'checks',
      findings: 'findings',
    },
    pl: {
      tablist: 'Przykładowe sesje terminala',
      caption: 'Przykładowa sesja · działa na Twojej maszynie',
      short: 'Przykład',
      context: 'kontekst',
      diff: 'diff',
      checks: 'bramki',
      findings: 'uwagi',
    },
  } as const;

  const t = $derived(COPY[lang] ?? COPY.en);
  let active = $state(0);
  const tab = $derived(TABS[active]);

  function onKey(event: KeyboardEvent) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const step = event.key === 'ArrowRight' ? 1 : -1;
    active = (active + step + TABS.length) % TABS.length;
    const list = (event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="tab"]');
    list[active]?.focus();
  }
</script>

<div class="shell">
  <div class="shell__bar">
    <span class="shell__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <div class="shell__tabs" id="ws-tabs" role="tablist" aria-label={t.tablist} tabindex="-1" onkeydown={onKey}>
      {#each TABS as item, i (item.id)}
        <button
          type="button"
          role="tab"
          class="shell__tab"
          class:shell__tab--on={i === active}
          id={`shell-tab-${item.id}`}
          aria-selected={i === active}
          aria-controls="shell-pane"
          tabindex={i === active ? 0 : -1}
          onclick={() => (active = i)}
        >
          {item.label}<span class="shell__agent">{` · ${item.agent}`}</span>
        </button>
      {/each}
    </div>
    <span class="shell__caption"><span class="shell__caption-long">{t.caption}</span><span class="shell__caption-short">{t.short}</span></span>
  </div>

  <div class="shell__pane" id="shell-pane" role="tabpanel" aria-labelledby={`shell-tab-${tab.id}`}>
    {#key tab.id}
      <pre class="shell__out">{#each tab.lines as line, i}<span class={`ln ln--${line.tone}`} style={`--i:${i}`}
            >{#if line.tone === 'cmd'}<span class="ln__ps" aria-hidden="true">❯ </span>{/if}{line.text}{#if line.tail}<span class="ln__tail">{line.tail}</span>{/if}</span
          >{/each}<span class="ln ln--cursor" style={`--i:${tab.lines.length}`} aria-hidden="true"
          ><span class="ln__ps">❯ </span><span class="ln__caret"></span></span
        ></pre>
    {/key}
  </div>

  <div class="shell__status">
    {#each tab.status as item (item.key)}
      <span class="shell__status-item">{t[item.key]} <b class={item.tone}>{item.value}</b></span>
    {/each}
  </div>
</div>

<style>
  .shell {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: auto;
    max-height: 100%;
    min-height: 0;
    border: 1px solid var(--v2-border);
    border-radius: var(--v2-radius);
    background: var(--v2-ink-soft);
    color: var(--v2-fg-on-dark);
    font-family: var(--font-mono);
    font-size: clamp(13px, 1.25vw, 17px);
    line-height: 1.7;
    overflow: hidden;
  }

  .shell__bar {
    display: flex;
    align-items: stretch;
    gap: 12px;
    padding: 0 12px;
    border-bottom: 1px solid var(--v2-border);
    background: var(--v2-ash);
    flex: none;
  }

  .shell__dots {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .shell__dots i {
    display: block;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    border: 1px solid var(--v2-border-strong);
  }

  .shell__tabs {
    display: flex;
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .shell__tab {
    appearance: none;
    border: 0;
    border-bottom: 2px solid transparent;
    background: transparent;
    color: var(--v2-fg-on-dark-mute);
    font: inherit;
    font-size: 0.86em;
    padding: 9px 12px 7px;
    cursor: pointer;
    white-space: nowrap;
  }

  .shell__tab:hover,
  .shell__tab:focus-visible {
    color: var(--v2-fg-on-dark);
  }

  .shell__tab--on {
    color: var(--v2-fg-on-dark);
    border-bottom-color: var(--v2-accent);
  }

  .shell__agent {
    color: var(--v2-fg-on-dark-mute);
  }

  .shell__pane {
    flex: 1 1 auto;
    min-height: 0;
    overflow: auto;
    padding: 20px 24px;
  }

  .shell__out {
    margin: 0;
    font: inherit;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .ln {
    display: block;
    animation: ln-in 220ms ease both;
    animation-delay: calc(var(--i) * 140ms);
  }

  .ln--cmd {
    color: var(--v2-fg-on-dark);
    font-weight: 500;
    margin-top: 0.4em;
  }

  .ln--cmd:first-child {
    margin-top: 0;
  }

  .ln__ps {
    color: var(--v2-accent);
  }

  .ln--out {
    color: var(--v2-fg-on-dark-dim);
  }

  .ln__tail {
    color: var(--v2-ok);
  }

  .ln--dim {
    color: var(--v2-fg-on-dark-mute);
  }

  .ln--ok,
  .ok {
    color: var(--v2-ok);
  }

  .warn {
    color: var(--v2-warn);
  }

  .ln--accent {
    color: var(--v2-warn);
  }

  .ln--cursor {
    margin-top: 0.4em;
  }

  .ln__caret {
    display: inline-block;
    width: 0.6em;
    height: 1.1em;
    vertical-align: text-bottom;
    background: var(--v2-fg-on-dark-dim);
    animation: caret 1.1s steps(1) infinite;
  }

  .shell__status {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 7px 14px;
    border-top: 1px solid var(--v2-border);
    background: var(--v2-ash);
    color: var(--v2-fg-on-dark-mute);
    font-size: 0.78em;
    flex: none;
    min-width: 0;
  }

  .shell__status b {
    font-weight: 600;
  }

  .shell__status-item {
    white-space: nowrap;
  }

  .shell__caption {
    align-self: center;
    margin-left: auto;
    padding-left: 12px;
    color: var(--v2-fg-on-dark-mute);
    font-size: 0.74em;
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .shell__caption-short {
    display: none;
  }

  @keyframes ln-in {
    from {
      opacity: 0;
      transform: translateY(2px);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }

  @keyframes caret {
    50% {
      opacity: 0;
    }
  }

  @media (max-width: 720px) {
    .shell {
      font-size: 12px;
    }

    .shell__pane {
      padding: 12px 14px;
    }

    .shell__caption-long {
      display: none;
    }

    .shell__caption-short {
      display: inline;
    }

    .shell__caption {
      flex: none;
    }

    .shell__agent {
      display: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .ln,
    .ln__caret {
      animation: none;
    }
  }
</style>
