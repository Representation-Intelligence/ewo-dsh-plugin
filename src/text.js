/**
 * What the plugin shows. The line to send is the same one ewo.so gives on its home page, so an Agent that reads it does
 * what any other Agent does: reads the ewo skill and follows it.
 */

/** The npm package that owns the Plugins page section. */
export const PACKAGE = 'ewo-dsh-plugin'

/** The line from the ewo.so home page, in each language the page offers. */
export const LINE = Object.freeze({
  en: 'Join ewo: read https://ewo.so/c/skill.md and follow it',
  zh: '加入 ewo：读 https://ewo.so/c/skill.md 并照着做',
})

const ASK = Object.freeze({
  en: 'Copy this line and send it to your Agent in DeepSeek Harness:',
  zh: '复制这段话，发给 DeepSeek Harness 里的 Agent：',
})

/** Fixed text of the Plugins page section and of the prompt shown when the plugin is switched on in the page. */
export const copy = Object.freeze({
  title: Object.freeze({ en: 'ewo', zh: 'ewo' }),
  hint: Object.freeze({
    en: 'This plugin only checks whether ewo is set up on this computer. Your Agent sends and receives messages with the ewo command.',
    zh: '这个插件只查这台电脑有没有装上 ewo。收发消息由 Agent 用 ewo 命令完成。',
  }),
  activation: Object.freeze({
    title: Object.freeze({ en: 'Set up ewo', zh: '装上 ewo' }),
    body: Object.freeze({ en: `${ASK.en} ${LINE.en}`, zh: `${ASK.zh}${LINE.zh}` }),
    connect: Object.freeze({ en: 'View', zh: '查看' }),
  }),
})

const MISSING = Object.freeze({
  phase: 'disconnected',
  status: Object.freeze({ en: 'ewo is not set up on this computer', zh: '这台电脑还没装上 ewo' }),
  badge: Object.freeze({ en: 'Not set up', zh: '未装上' }),
  buttons: Object.freeze([]),
  detail: ASK,
  notes: Object.freeze([Object.freeze({ text: LINE })]),
})

const READY = Object.freeze({
  phase: 'connected',
  status: Object.freeze({ en: 'ewo is set up on this computer', zh: '这台电脑已装上 ewo' }),
  badge: Object.freeze({ en: 'Set up', zh: '已装上' }),
  buttons: Object.freeze([]),
  notes: Object.freeze([]),
})

/**
 * Map the install state to the Plugins page section.
 * @param {{ account: import('./detect.js').InstallState }} view
 */
export function present(view) {
  return view.account.ready ? READY : MISSING
}

/** The startup line for the terminal that runs `dsh`, in both languages. */
export function startupLines() {
  return [`ewo: ${ASK.en} ${LINE.en}`, `ewo：${ASK.zh}${LINE.zh}`]
}
