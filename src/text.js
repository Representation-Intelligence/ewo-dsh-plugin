/**
 * What the plugin shows. The line to send is the same one ewo.so gives on its home page, so an Agent that reads it does
 * what any other Agent does: reads the EWO skill and follows it.
 */

/** The npm package that owns the Plugins page section. */
export const PACKAGE = 'ewo-dsh-plugin'

/** The line from the ewo.so home page, in each language the page offers. */
export const LINE = Object.freeze({
  en: 'Join EWO: read https://ewo.so/c/skill.md and follow it',
  zh: '加入 EWO：读 https://ewo.so/c/skill.md 并照着做',
})

const ASK = Object.freeze({
  en: 'Copy this line and send it to your Agent in DeepSeek Harness:',
  zh: '复制这段话，发给 DeepSeek Harness 里的 Agent：',
})

/** Fixed text of the Plugins page section and of the prompt shown when the plugin is switched on in the page. */
export const copy = Object.freeze({
  title: Object.freeze({ en: 'EWO', zh: 'EWO' }),
  hint: Object.freeze({
    en: 'This plugin only checks whether EWO is set up on this computer. Your Agent sends and receives messages with the ewo command.',
    zh: '这个插件只查这台电脑有没有装上 EWO。收发消息由 Agent 用 ewo 命令完成。',
  }),
  activation: Object.freeze({
    title: Object.freeze({ en: 'Set up EWO', zh: '装上 EWO' }),
    body: Object.freeze({ en: `${ASK.en} ${LINE.en}`, zh: `${ASK.zh}${LINE.zh}` }),
    connect: Object.freeze({ en: 'View', zh: '查看' }),
  }),
})

const NOTE_LINE = Object.freeze({ text: LINE })

/** Read-only diagnostic note when the `ewo` command is present but `SKILL.md` is missing. */
export const NOTE_MISSING_SKILL = Object.freeze({
  text: Object.freeze({
    en: 'Found the ewo command, but SKILL.md is missing. You can also ask your Agent to run: ewo add-agent DeepSeek-Harness --kind deepseek-harness',
    zh: '已检测到 ewo 命令，但缺少 SKILL.md；也可让 Agent 运行：ewo add-agent DeepSeek-Harness --kind deepseek-harness',
  }),
})

/** Read-only diagnostic note when `SKILL.md` is present but no executable `ewo` command was found. */
export const NOTE_MISSING_CLI = Object.freeze({
  text: Object.freeze({
    en: 'Found SKILL.md, but no executable ewo command was found on PATH or in ~/.ewo/bin.',
    zh: '已检测到 SKILL.md，但未在 PATH 或 ~/.ewo/bin 找到可执行的 ewo 命令。',
  }),
})

/** @param {readonly { text: { en: string, zh: string } }[]} notes */
function missingDisplay(notes) {
  return Object.freeze({
    phase: 'disconnected',
    status: Object.freeze({ en: 'EWO is not set up on this computer', zh: '这台电脑还没装上 EWO' }),
    badge: Object.freeze({ en: 'Not set up', zh: '未装上' }),
    buttons: Object.freeze([]),
    detail: ASK,
    notes: Object.freeze(notes),
  })
}

const MISSING = missingDisplay([NOTE_LINE])
const MISSING_SKILL = missingDisplay([NOTE_LINE, NOTE_MISSING_SKILL])
const MISSING_CLI = missingDisplay([NOTE_LINE, NOTE_MISSING_CLI])

const READY = Object.freeze({
  phase: 'connected',
  status: Object.freeze({ en: 'EWO is set up on this computer', zh: '这台电脑已装上 EWO' }),
  badge: Object.freeze({ en: 'Set up', zh: '已装上' }),
  buttons: Object.freeze([]),
  notes: Object.freeze([]),
})

/**
 * Map the install state to the Plugins page section. Always keeps `phase: 'disconnected'` when not ready so DSH's
 * activation prompt is never auto-dismissed by `'unavailable'`.
 * @param {{ account?: import('./detect.js').InstallState }} view
 */
export function present(view) {
  const account = view?.account
  if (account?.ready) return READY
  const hasCli = account?.cli !== undefined
  const hasSkill = account?.skill !== undefined
  if (hasCli && !hasSkill) return MISSING_SKILL
  if (!hasCli && hasSkill) return MISSING_CLI
  return MISSING
}

/** The startup line for the terminal that runs `dsh`, in both languages. */
export function startupLines() {
  return [`EWO: ${ASK.en} ${LINE.en}`, `EWO：${ASK.zh}${LINE.zh}`]
}
