import { useSyncExternalStore } from 'react';

/**
 * 轻量多语言：中文是源语言，英文按「中文原句」查表。
 * 这样现有组件不需要先抽象 key，没翻译到的句子会自动保留中文，
 * 可以按界面分批补齐，不会出现空白或 key 泄漏。
 */
export type Lang = 'zh' | 'en';

const STORAGE_KEY = 'glimnote.lang';

/** 英文词表：源句 -> 英文。动态句子用 {name} 占位 */
const EN: Record<string, string> = {
  // 通用
  设置: 'Settings',
  关闭: 'Close',
  取消: 'Cancel',
  确定: 'OK',
  删除: 'Delete',
  保存: 'Save',
  重命名: 'Rename',
  新建: 'New',
  打开: 'Open',
  编辑: 'Edit',
  更多: 'More',
  更多操作: 'More actions',
  搜索: 'Search',
  全部: 'All',
  恢复: 'Restore',
  永久删除: 'Delete permanently',
  清空: 'Clear',
  未分类: 'Uncategorized',
  筛选: 'Filter',
  知道了: 'Got it',

  // 侧栏 / 智能视图
  首页: 'Home',
  全部笔记: 'All notes',
  置顶: 'Pinned',
  灵感: 'Ideas',
  待办: 'Tasks',
  日历: 'Calendar',
  全部标签: 'All tags',
  '收起 ↑': 'Collapse ↑',
  收起分类: 'Collapse categories',
  展开分类: 'Expand categories',
  管理分类: 'Manage categories',
  还没有分类: 'No categories yet',
  还没有归类的待办: 'No uncategorized tasks',
  笔记本: 'Notebooks',
  新建笔记本: 'New notebook',
  '笔记本名称，可用 / 分层': 'Notebook name; use / for nesting',
  '还没有笔记本，点右上角 + 新建': 'No notebooks yet. Use + in the top right to create one.',
  标签: 'Tags',
  回收站: 'Trash',
  快捷访问: 'Quick access',
  今日日记: 'Today’s journal',
  '打开今日日记  Ctrl+D': 'Open today’s journal  Ctrl+D',
  写几句今天: 'Write a few lines about today',
  折叠: 'Collapse',
  展开: 'Expand',
  笔记本操作: 'Notebook actions',
  新建子笔记本: 'New sub-notebook',
  删除笔记本: 'Delete notebook',
  立即重新锁定: 'Lock again now',
  解除隐私锁: 'Remove privacy lock',
  上级笔记本已加锁: 'Parent notebook is locked',
  已加隐私锁: 'Privacy lock enabled',
  '隐私锁（本次已解锁）': 'Privacy lock (unlocked this session)',
  开启隐私锁: 'Enable privacy lock',
  '只看「{name}」': 'Show only “{name}”',
  '在「{name}」下新建': 'New under “{name}”',
  '删除笔记本「{name}」？': 'Delete notebook “{name}”?',
  '其中 {n} 篇笔记会移到回收站，30 天内都可以恢复。':
    'Its {n} notes will move to Trash and can be restored within 30 days.',
  '这是一个空笔记本，删除后不可恢复。': 'This notebook is empty. Deleting it cannot be undone.',
  '筛选标签：{tag}（{n}）': 'Tag filter: {tag} ({n})',
  '全部标签 →': 'All tags →',
  周日: 'Sunday',
  周一: 'Monday',
  周二: 'Tuesday',
  周三: 'Wednesday',
  周四: 'Thursday',
  周五: 'Friday',
  周六: 'Saturday',

  // 笔记列表
  今日: 'Today',
  '近 7 天': 'Last 7 days',
  '近 1 月': 'Last 30 days',
  最近7天: 'Last 7 days',
  搜索结果: 'Search results',
  '保留 30 天': 'kept for 30 days',
  还没有记录: 'no entries yet',
  所有笔记本中的内容: 'Across all notebooks',
  取消置顶: 'Unpin',
  所在笔记本已加锁: 'Notebook is locked',
  在新窗口打开: 'Open in new window',
  '移动到…': 'Move to…',
  移到回收站: 'Move to trash',
  '移到回收站？': 'Move to trash?',
  '笔记会移到回收站，30 天内都可以恢复。': 'The note goes to Trash and can be restored within 30 days.',
  不再提醒: 'Don’t remind me again',
  隐私笔记: 'Private note',
  未命名笔记: 'Untitled note',
  '已锁定 · 输入密码后查看': 'Locked · enter password to view',
  空白笔记: 'Empty note',
  已置顶: 'Pinned',
  写日记: 'Write journal',
  打开这一天的日记: 'Open this day’s journal',
  '新建笔记  Ctrl+N': 'New note  Ctrl+N',
  '搜索标题、正文或标签': 'Search titles, text or tags',
  清除: 'Clear',
  按修改时间筛选: 'Filter by modified time',
  回收站是空的: 'Trash is empty',
  这一天还没有记录: 'No entries on this day',
  没有找到相关笔记: 'No matching notes',
  这里还没有笔记: 'No notes here yet',
  '删除的笔记会在这里保留 30 天，随时可以恢复。': 'Deleted notes stay here for 30 days and can be restored anytime.',
  '写几句当天的事；有记录的日子会在日历上亮一个点。':
    'Write a few lines about the day; days with entries get a dot on the calendar.',
  '换个关键词试试，或者用 Ctrl+K 打开全局搜索。': 'Try another keyword, or press Ctrl+K for global search.',
  '写下第一个想法，它会立刻保存在本地。': 'Write your first thought — it is saved locally right away.',
  写这一天的日记: 'Write this day’s journal',
  新建一篇笔记: 'Create a note',
  查看全部: 'View all',
  新建笔记: 'New note',
  删除后可在回收站找回: 'Deleted notes can be restored from Trash',
  按月翻看日记: 'Browse journals by month',
  按相关度排序: 'Sort by relevance',
  按修改时间分组: 'Group by modified time',
  按更新时间: 'Sort by updated time',
  篇: 'notes',
  '清空回收站？': 'Empty trash?',
  '此操作会从所有设备上永久删除这些笔记，无法恢复。':
    'This permanently deletes these notes from all devices. It cannot be undone.',
  回收站已清空: 'Trash emptied',

  // 编辑器
  '目录  Ctrl+Shift+O': 'Outline  Ctrl+Shift+O',
  'AI 写作助手：润色选中文字、接着续写': 'AI writing assistant: polish a selection or continue writing',
  专注模式: 'Focus mode',
  'AI 写作助手': 'AI writing assistant',
  恢复这篇笔记: 'Restore this note',
  已恢复到选中的版本: 'Restored the selected version',
  撤销: 'Undo',
  '永久删除这篇笔记？': 'Delete this note permanently?',
  位于回收站: 'In trash',
  已保存本地: 'Saved locally',
  '纯 Markdown 文件': 'Plain Markdown file',
  '约 {n} 分钟阅读': '~{n} min read',
  '{n} 字': '{n} words',
  其他笔记提到了它: 'Mentioned in other notes',
  '找不到笔记「{title}」': 'Note “{title}” not found',
  已保存: 'Saved',

  // AI 面板
  'AI 写作': 'AI Writing',
  'AI 续写': 'Continue with AI',
  'AI 美化': 'Polish with AI',
  续写: 'Continue',
  美化: 'Polish',
  润色: 'Polish',
  从光标处接着往下写: 'Keep writing from the cursor',
  '让文字更通顺、更有条理': 'Make the text clearer and smoother',
  '告诉 AI 想怎么写（可选）': 'Tell AI how to write (optional)',
  '例如：更口语一些、加一句结尾、改成英文…': 'e.g. more conversational, add a closing line, translate to English…',
  '不填写也可以直接生成。': 'Leave it blank to generate anyway.',
  '已选中 {n} 字，将美化这部分。': '{n} characters selected — this part will be polished.',
  '美化需要先在正文中选中文字。': 'Select some text in the note first to polish it.',
  '会从光标位置接着往下写。': 'AI will continue from the cursor.',
  生成草稿: 'Generate draft',
  '正在生成…': 'Generating…',
  '通常几秒，长文会久一点': 'Usually a few seconds; longer text takes longer',
  'AI 草稿': 'AI draft',
  润色建议: 'Polish suggestion',
  续写草稿: 'Continuation draft',
  'AI 生成的内容': 'AI-generated content',
  'AI 内容仅供参考，采纳前请核对一下。': 'AI content is for reference — review it before applying.',
  重试: 'Retry',
  替换选中: 'Replace selection',
  插入到光标: 'Insert at cursor',
  已替换为润色后的文字: 'Selection replaced with polished text',
  已插入续写内容: 'Continuation inserted',
  '先在设置里选好 AI 服务商并填写 Key': 'Choose an AI provider and enter your key in Settings first',
  '先选中要润色的文字，再点润色': 'Select the text to polish first',
  '先写几句，再让 AI 接着写': 'Write a few sentences before asking AI to continue',
  先在正文里点一下要处理的位置: 'Click in the note where you want AI to work first',
  '编辑器已关闭，请重新打开这篇笔记': 'The editor is closed. Reopen this note.',
  'AI 设置…': 'AI settings…',
  'AI 设置': 'AI settings',

  // AI 写作聊天窗
  你: 'You',
  'AI 助手': 'AI',
  未配置模型: 'No model configured',
  '和 AI 一起写': 'Write with AI',
  '选中正文里的文字再打开，会自动作为引用带进对话；也可以直接提问或让它改写、续写。':
    'Select text in the note before opening — it comes in as a quote. You can also just ask a question or have AI rewrite or continue.',
  '去设置 AI 模型': 'Set up an AI model',
  引用或选中的文字: 'Quoted or selected text',
  从光标处接着写: 'Continue from the cursor',
  总结全文: 'Summarize',
  提炼要点: 'Key points',
  翻译: 'Translate',
  引用或整篇: 'Quote or whole note',
  '默认只发送引用内容；需要时再切到「整篇笔记」。':
    'Only quoted text is sent by default. Switch to “Whole note” when needed.',
  新对话: 'New chat',
  放大: 'Expand',
  还原大小: 'Restore size',
  收起: 'Collapse',
  '正在思考…': 'Thinking…',
  复制: 'Copy',
  已复制: 'Copied',
  已插入到光标位置: 'Inserted at the cursor',
  已替换引用的文字: 'Quoted text replaced',
  替换引用: 'Replace quote',
  重新生成这条回复: 'Regenerate this reply',
  '引用 {n} 字': 'Quote · {n} chars',
  '引用选中的 {n} 字': 'Quote selected text ({n} chars)',
  用当前选区更新引用: 'Update quote from current selection',
  先在正文里重新选中: 'Select text in the note first',
  移除引用: 'Remove quote',
  删除这条引用: 'Delete this quote',
  '想让我怎么改这段引用？也可以直接问…': 'How should I revise this quote? You can also just ask…',
  '问点什么，或让我改写、续写这篇笔记…': 'Ask something, or have me rewrite or continue this note…',
  '给 AI 发消息': 'Message AI',
  仅引用: 'Quote only',
  光标附近: 'Near cursor',
  整篇笔记: 'Whole note',
  '发给 AI 的上下文': 'Context sent to AI',
  只发送引用的内容: 'Send only the quoted text',
  发送光标附近的一段正文: 'Send a passage around the cursor',
  '发送整篇笔记（过长会截断）': 'Send the whole note (truncated if long)',
  'Enter 发送 · Shift+Enter 换行': 'Enter to send · Shift+Enter for a new line',
  发送: 'Send',
  停止生成: 'Stop generating',
  先在正文里选中一段文字: 'Select some text in the note first',
  '原文已改动，请重新选中要替换的内容': 'The note changed. Select the text to replace again.',
  '没能写入剪贴板，请手动选中复制': 'Could not access the clipboard. Select and copy manually.',
  '请润色引用的这段文字：保持原意，让表达更自然、准确，标点规范；直接给出润色后的正文。':
    'Polish the quoted text: keep the meaning, make it clearer and more natural, and fix punctuation. Return only the revised text.',
  '请接着光标前的正文继续写，保持同样的语气和节奏；直接给出续写内容。':
    'Continue from the text before the cursor in the same tone and rhythm. Return only the continuation.',
  '请总结这篇笔记的要点，分条列出，保留关键信息和数字。':
    'Summarize the key points of this note as a list, keeping important facts and numbers.',
  '请把引用的内容翻译成英文，保留原有结构和 Markdown 格式。':
    'Translate the quoted content into English, keeping its structure and Markdown formatting.',
  '请把这篇笔记翻译成英文，保留原有结构和 Markdown 格式。':
    'Translate this note into English, keeping its structure and Markdown formatting.',
  'AI 写作助手：对话、润色选中文字、接着续写': 'AI writing assistant: chat, polish a selection, or continue writing',

  // 设置
  '界面、同步与本地数据': 'Interface, sync and local data',
  常规: 'General',
  同步: 'Sync',
  通知: 'Notifications',
  安全: 'Security',
  统计: 'Stats',
  快捷键: 'Shortcuts',
  关于: 'About',
  工作区: 'Workspace',
  默认工作区: 'Default workspace',
  外观: 'Appearance',
  主题: 'Theme',
  编辑器字号: 'Editor font size',
  语言: 'Language',
  界面语言: 'Interface language',
  浅色: 'Light',
  暖白: 'Warm white',
  深色: 'Dark',
  跟随系统: 'Follow system',
  '同时影响编辑与阅读预览里的正文字号。': 'Also affects body text in the editor and reading preview.',
  '浅色更亮更中性、靠细线分区；暖白偏米黄。跟随系统会随操作系统的深浅色自动切换。':
    'Light is brighter and more neutral with fine dividers; Warm white is slightly sepia. Follow system switches with your OS.',
  '切换后立即生效；英文目前覆盖常用界面，较深的设置页仍以中文显示。':
    'Applies immediately. English currently covers the main interface; some deeper settings remain in Chinese.',
  简体中文: '简体中文',
  昨天: 'Yesterday',
  今天: 'Today',
  本周: 'This week',
  本月: 'This month',
  更早: 'Earlier',

  // 编辑器菜单 / 工具条
  重做: 'Redo',
  '导出 Markdown': 'Export Markdown',
  '导出 HTML': 'Export HTML',
  '打印 / 保存 PDF': 'Print / Save as PDF',
  切回编辑: 'Back to editing',
  阅读预览: 'Reading preview',
  阅读模式: 'Reading mode',
  '阅读模式（只读）  Ctrl+Shift+R': 'Reading mode (read-only)  Ctrl+Shift+R',
  '阅读模式 · 只读': 'Reading mode · Read-only',
  退出阅读: 'Exit reading',
  创建副本: 'Duplicate note',
  '历史版本…': 'Version history…',
  '已导出 HTML（图片已内嵌）': 'HTML exported (images embedded)',
  已创建副本: 'Duplicate created',
  '点击移除标签 #{tag}': 'Click to remove tag #{tag}',
  加标签: 'Add tag',
  标签名: 'Tag name',
  '删除于 {date}': 'Deleted {date}',
  '其他笔记提到了它 · {n}': 'Mentioned in other notes · {n}',
  '删除后无法恢复，也不会再出现在其他设备上。':
    'This cannot be undone, and the note will disappear from your other devices.',
  '纯 Markdown 文件 · {path}': 'Plain Markdown file · {path}',
  '已保存本地 · {time}': 'Saved locally · {time}',
  '从左侧选择一篇笔记查看内容。': 'Pick a note on the left to read it.',
  '恢复后会回到原来的笔记本。': 'Restored notes return to their original notebook.',
  '选一篇笔记，或者开始新的': 'Pick a note, or start a new one',
  '所有内容都保存在本地，断网也能继续写。': 'Everything is stored locally, so you can keep writing offline.',
  '专注模式  Ctrl+Shift+F': 'Focus mode  Ctrl+Shift+F',
  列表与引用: 'Lists and quotes',
  列表: 'Lists',
  插入: 'Insert',
  '更多插入：附件、分页符': 'More inserts: attachments, page break',
  '更多行内格式：删除线、颜色、对齐': 'More inline formats: strikethrough, color, alignment',
  '插入内容：链接、引用链接、图片、附件、代码块、表格、分割线、分页符':
    'Insert: link, note link, image, attachment, code block, table, divider, page break',
  '富文本编辑 · 点击查看原始 Markdown': 'Rich text · click to view raw Markdown',
  '正在显示原始 Markdown · 点击回到富文本': 'Showing raw Markdown · click to return to rich text',
  '查看原始 Markdown 语法': 'View raw Markdown syntax',
  回到所见即所得: 'Back to what-you-see-is-what-you-get',
  代码块已插入: 'Code block inserted',
  '加粗  Ctrl+B': 'Bold  Ctrl+B',
  '斜体  Ctrl+I': 'Italic  Ctrl+I',
  删除线: 'Strikethrough',
  '字体颜色 / 背景色': 'Text color / highlight',
  对齐方式: 'Alignment',
  无序列表: 'Bullet list',
  编号列表: 'Numbered list',
  复选框: 'Checklist',
  '复选框  Ctrl+Shift+X': 'Checklist  Ctrl+Shift+X',
  引用: 'Quote',
  '链接…': 'Link…',
  '插入链接  Ctrl+Shift+K': 'Insert link  Ctrl+Shift+K',
  '引用链接…': 'Note link…',
  '引用链接：插到另一篇笔记上（双链）': 'Note link: link to another note (bidirectional)',
  '图片…': 'Image…',
  '插入图片…': 'Insert image…',
  '附件…': 'Attachment…',
  '插入附件…': 'Insert attachment…',
  '代码块…': 'Code block…',
  '插入代码块…': 'Insert code block…',
  粘贴并格式化: 'Paste and format',
  '表格…': 'Table…',
  '插入表格…': 'Insert table…',
  在弹窗里填: 'Fill in the dialog',
  分割线: 'Divider',
  插入分割线: 'Insert divider',
  分页符: 'Page break',
  插入分页符: 'Insert page break',
  显示文字: 'Display text',
  链接文字: 'Link text',
  链接地址: 'Link URL',
  链接: 'Link',
  在浏览器里打开: 'Open in browser',
  复制链接: 'Copy link',
  链接已复制: 'Link copied',
  编辑链接: 'Edit link',
  移除链接: 'Remove link',
  '搜索笔记标题…': 'Search note titles…',
  没有找到其它笔记: 'No other notes found',
  插入后点一下就能跳到那篇笔记: 'Click it later to jump to that note',
  字体颜色: 'Text color',
  文字背景: 'Text highlight',
  默认颜色: 'Default color',
  无背景色: 'No highlight',
  '文字颜色：{name}': 'Text color: {name}',
  '背景色：{name}': 'Highlight: {name}',
  左对齐: 'Align left',
  居中: 'Align center',
  右对齐: 'Align right',
  字号: 'Size',
  '字号：{name}': 'Size: {name}',
  '，点击选择': ', click to choose',
  选择字号: 'Choose text size',
  红色: 'Red',
  橙色: 'Orange',
  黄色: 'Yellow',
  绿色: 'Green',
  青色: 'Cyan',
  蓝色: 'Blue',
  紫色: 'Purple',
  灰色: 'Gray',
  粉色: 'Pink',
  '{n} 篇': '{n} notes',
  '{n} 篇 · 保留 30 天': '{n} notes · kept for 30 days',
  '“{q}” · {n} 篇': '“{q}” · {n} notes',
  快捷入口与今天的概况: 'Quick access and today at a glance',
  你标记为重要的笔记: 'Notes you marked as important',
  '随手记下的碎片，整理后变成笔记或待办': 'Quick fragments — turn them into notes or tasks later',
  '独立的任务清单，按截止日期整理': 'A standalone task list sorted by due date',
  正文里插入过图片的笔记: 'Notes with images in the body',
  一周内修改过的笔记: 'Notes changed in the past week',
  按月查看日记与当天记录: 'Browse journals and daily entries by month',
  按修改时间倒序分组: 'Grouped by modified time, newest first',
  智能列表: 'Smart list',

  // 首页
  夜深了: 'Late night',
  早上好: 'Good morning',
  中午好: 'Good afternoon',
  下午好: 'Good afternoon',
  晚上好: 'Good evening',
  '今天想写点什么？': 'What would you like to write today?',
  '今天还有 {n} 件事': '{n} things left today',
  '已经连续记录 {n} 天，': '{n}-day writing streak, ',
  '本周写了 {words} 字 · {days} 天有更新': '{words} words this week · updated on {days} days',
  '{words} 字': '{words} words',
  '共 {words} 字': '{words} words total',
  '连续 {n} 天': '{n}-day streak',
  '随手记一句想法，回车存入灵感…': 'Jot a quick idea; press Enter to save to Ideas…',
  存入灵感: 'Save to Ideas',
  已记进灵感: 'Saved to Ideas',
  '有 {n} 个首页入口文件格式不对，已经跳过，不会影响笔记和待办。':
    '{n} home shortcut files had invalid formats and were skipped. Notes and tasks are unaffected.',
  今日概况: 'Today at a glance',
  今天到期: 'Due today',
  已逾期: 'Overdue',
  待整理灵感: 'Ideas to sort',
  已写: 'Written',
  未写: 'Not yet',
  快捷入口: 'Quick access',
  '笔记、日记、网址和小应用都在这里；拖动可以排序。':
    'Notes, journals, websites and mini apps all live here. Drag to reorder.',
  新建分组: 'New group',
  '挑一个现成的小应用装上，也可以导入 Claude、WorkBuddy 生成的 HTML 或 zip':
    'Install a ready-made mini app, or import HTML / zip generated by Claude or WorkBuddy',
  应用市场: 'App market',
  'AI 小应用': 'AI mini apps',
  还没有快捷入口: 'No shortcuts yet',
  '新建一个分组，把常用的笔记、日记或网址放进来。':
    'Create a group and add the notes, journals or websites you use most.',
  本周写作: 'Writing this week',
  继续写: 'Keep writing',
  最近修改: 'Recently edited',
  根目录: 'Root',
  '还没有笔记，先写第一篇吧。': 'No notes yet — write your first one.',
  最近笔记: 'Recent notes',
  '最近 7 天': 'Last 7 days',
  '最近更新会出现在这里。': 'Recent updates will appear here.',
  '让 AI 做个小工具': 'Let AI build a mini tool',
  '计算器、JSON 格式化、番茄钟……描述一下，生成后直接从快捷入口打开。':
    'Calculators, JSON formatters, pomodoro timers… describe it, then open it from Quick access.',
  去生成: 'Create one',
  '已保存 {n} 个应用': '{n} apps saved',
  打开日历: 'Open calendar',
  写今日日记: 'Write today’s journal',
  刷新首页: 'Refresh home',

  // 待办
  '正在读取任务库…': 'Loading tasks…',
  '{n} 条未完成': '{n} open',
  '{n} 条跟进中': '{n} in progress',
  '{n} 条已过期': '{n} overdue',
  '{n} 条': '{n} items',
  分类: 'Category',
  待办操作: 'Task actions',
  'AI 总结完成的待办，并写入今天的日记': 'Let AI summarize completed tasks into today’s journal',
  'AI 总结': 'AI summary',
  搜索待办: 'Search tasks',
  按状态筛选: 'Filter by status',
  状态: 'Status',
  '添加待办，回车保存': 'Add a task, press Enter to save',
  '回车保存 · Esc 取消': 'Enter to save · Esc to cancel',
  添加待办: 'Add task',
  '输入标题后回车保存；写「明天下午 3 点」「周五 18:00」会自动识别为截止时间':
    'Type a title and press Enter. Phrases like “tomorrow 3pm” or “Friday 18:00” become the due time.',
  设置截止日期: 'Set due date',
  设置截止日期与到点提醒: 'Set due date and reminder time',
  日期: 'Date',
  时间: 'Time',
  清除时间: 'Clear time',
  清除日期与时间: 'Clear date and time',
  设置优先级: 'Set priority',
  截止日期早于今天: 'Due before today',
  '搜索「{q}」': 'Search “{q}”',
  没有匹配的待办: 'No matching tasks',
  试试更短的关键词: 'Try a shorter keyword',
  还没有待办: 'No tasks yet',
  '在上面输入框里加一条；待办和笔记分开存，不会混进正文':
    'Add one in the box above. Tasks are stored separately from notes.',
  添加第一条待办: 'Add your first task',
  没有未分类的待办: 'No uncategorized tasks',
  '「{name}」还没有待办': 'No tasks in “{name}” yet',
  '在上面输入框加一条，会自动归到这里': 'Add one above and it will be filed here automatically',
  都做完了: 'All done',
  '最近 14 天完成 {n} 条': '{n} completed in the last 14 days',
  看看已完成: 'View completed',
  没有符合条件的待办: 'No tasks match',
  '换一个筛选，或清除筛选': 'Try another filter, or clear filters',
  清除筛选: 'Clear filters',
  '按类型、来源、分类和标签筛选': 'Filter by type, source, category, and tags',
  取消这个筛选: 'Remove this filter',
  已完成: 'Completed',
  完成时间范围: 'Completion range',
  这个区间还没有完成的待办: 'No completed tasks in this range',
  显示更多: 'Show more',
  '还剩 {n} 条': '{n} remaining',
  '共 {total} 条 · 已显示 {shown} 条': '{total} total · showing {shown}',
  ' · 更早的记录可切到「全部」': ' · switch to All for older records',
  '已筛选 · {a} → {b} 条': 'Filtered · {a} → {b}',
  按截止日期分组: 'Grouped by due date',
  '已过期 {n} 天': '{n} days overdue',
  '错过 {n} 次': 'Missed {n} times',
  '这是循环任务欠账，含之前错过的 {n} 次；完成后只销这一次欠账':
    'Overdue repeat: {n} missed occurrences in total; completing clears this backlog',
  '循环欠账：含之前错过的 {n} 次，完成后只销这一次欠账':
    'Repeat backlog: includes {n} missed occurrences; completing clears this backlog',
  明天: 'Tomorrow',
  未命名待办: 'Untitled task',
  已过期: 'Overdue',
  '7 天内': 'Within 7 days',
  '1 个月内': 'Within a month',
  以后: 'Later',
  无日期: 'No date',
  待整理: 'To sort',
  跟进中: 'In progress',
  高: 'High',
  普通: 'Normal',
  低: 'Low',
  近7天: 'Last 7 days',
  近1月: 'Last 30 days',
  同步中: 'Syncing',
  已同步: 'Synced',
  离线: 'Offline',
  网络不通: 'No network connection',
  同步失败: 'Sync failed',
  需要处理: 'Needs attention',
  笔记已不存在: 'Note no longer exists',
  网页: 'Website',
  系统应用: 'System app',
  应用已不存在: 'App no longer exists',
  智能视图: 'Smart view',
  笔记本已不存在: 'Notebook no longer exists',
  常用: 'Frequently used',

  // 全局搜索
  全局搜索: 'Global search',
  '输入标题，快速切换笔记…': 'Type a title to switch notes…',
  '搜索笔记内容、标题或命令…': 'Search note content, titles or commands…',
  清空搜索: 'Clear search',
  '没有找到「{q}」': 'No results for “{q}”',
  还没有笔记: 'No notes yet',
  '换个关键词试试，也可以先用下面的语法缩小范围': 'Try another keyword, or narrow the search with the syntax below.',
  选择: 'Select',
  '找到 {n} 项': '{n} results',
  '{n} 篇笔记': '{n} notes',
  ' · 已隐藏 {n} 篇加锁笔记': ' · {n} locked notes hidden',
  '已导入 {n} 篇笔记到「{target}」': 'Imported {n} notes into “{target}”',
  '没有可导入的 Markdown 文件': 'No Markdown files to import',

  // 主框架 / 标题栏
  '正在打开你的笔记本…': 'Opening your notebooks…',
  仅本地: 'Local only',
  重新连接云端同步: 'Reconnect cloud sync',
  '笔记仅保存在本地，点击设置同步': 'Notes are local only. Click to set up sync.',
  '这个设备还没有可用的授权令牌（重启应用或换浏览器后需要重新粘贴一次）。点这里重新连接，笔记和仓库设置都还在':
    'This device has no valid token yet (re-paste it after restarting or switching browsers). Click to reconnect — notes and repo settings are still here.',
  '笔记只存在这台电脑。点这里连接 GitCode、Gitee 或 GitHub 的私有仓库，免费、自动同步':
    'Notes only exist on this computer. Click to connect a private GitCode, Gitee or GitHub repo — free and automatic.',
  '回到首页  Ctrl+Shift+H': 'Back to Home  Ctrl+Shift+H',
  '搜索  Ctrl+K': 'Search  Ctrl+K',
  '打开桌面浮窗：待办、灵感随手记': 'Open desktop widget: tasks and quick ideas',
  打开桌面浮窗: 'Open desktop widget',
  收起桌面浮窗: 'Hide desktop widget',
  浮窗: 'Widget',
  '收起 / 展开侧栏  Ctrl+\\': 'Collapse / expand sidebar  Ctrl+\\',

  // 自动更新
  '发现新版本 {v}': 'New version {v} is available',
  发现新版本: 'New version available',
  '更新已下载完成。': 'The update has been downloaded.',
  '新版本包含功能改进与问题修复，更新不会影响本地笔记。':
    'This update brings improvements and fixes. Your local notes are not affected.',
  稍后再说: 'Maybe later',
  稍后提醒: 'Remind me later',
  立即更新: 'Update now',
  后台下载: 'Download in background',
  '正在下载安装包…': 'Downloading installer…',
  '下载失败，请稍后重试。': 'Download failed. Please try again later.',
  忽略此版本: 'Skip this version',
  '{n} 秒后自动重启安装': 'Restarting to install in {n}s',
  '更新已下载，可以立即重启安装': 'Update downloaded — ready to restart and install',
  '需要先保存并同步笔记，完成后会自动关闭旧版本。':
    'Notes will be saved and synced first, then the old version closes automatically.',
  '正在保存笔记并重启安装…': 'Saving notes and restarting to install…',
  取消自动安装: 'Cancel auto install',
  立即重启安装: 'Restart and install now',
  '安装时如果 360 安全卫士 / 电脑管家提示「修改文件」，请选择「允许」，否则更新会中断。建议更新期间暂时退出这类软件。':
    'If 360 Security or another security suite warns about modifying files during installation, choose “Allow” — otherwise the update will be interrupted. Consider exiting such software while updating.',
  '应用已上锁：先在主窗口输入密码解锁，再打开浮窗；可以在「设置 → 安全 → 密码锁」关闭。':
    'The app is locked. Unlock it in the main window first, then open the widget. You can turn this off in Settings → Security → Password lock.',
  '浮窗没能打开，可以再试一次': 'Could not open the widget. Please try again.',
  // 桌面浮窗
  笔记: 'Note',
  '{m} 月 {d} 日': '{m}/{d}',
  网址: 'Website',
  'AI 应用': 'AI app',
  '第 {v} 版': 'v{v}',
  '快捷入口读取失败：{msg}': 'Couldn’t load shortcuts: {msg}',
  '读取失败：{msg}': 'Couldn’t load: {msg}',
  '待办浮窗 · 萤光笔记': 'Tasks widget · Glimnote',
  '初始化失败：{msg}': 'Couldn’t start: {msg}',
  '已加入今天 {time}': 'Added to today at {time}',
  已加入今天: 'Added to today',
  已加入待整理: 'Added to Inbox',
  '已加入 {when}': 'Added to {when}',
  '已加入 {when} {time}': 'Added to {when} at {time}',
  待办没保存成功: 'Couldn’t save the task',
  勾选没写进磁盘: 'Couldn’t save the checkmark',
  已移入回收站: 'Moved to Trash',
  '删除失败，待办还在': 'Couldn’t delete; the task is still here',
  灵感已记下: 'Idea saved',
  灵感没保存成功: 'Couldn’t save the idea',
  灵感已删除: 'Idea deleted',
  '删除失败，灵感还在': 'Couldn’t delete; the idea is still here',
  已撤销: 'Undone',
  撤销失败: 'Couldn’t undo',
  '已重新关联到「{name}」': 'Relinked to “{name}”',
  这个入口还没指定笔记: 'This shortcut has no note selected yet',
  '这篇笔记已经不在仓库里了，可以回首页编辑入口重新指向':
    'This note is no longer in the repo. Edit the shortcut on the home page to point it elsewhere.',
  今日日记打不开: 'Couldn’t open today’s journal',
  网址打不开: 'Couldn’t open the website',
  系统应用只能在桌面客户端里打开: 'System apps can only be opened in the desktop app',
  '这个 AI 应用已经删除了': 'This AI app has been deleted',
  '「{name}」最多放 {n} 个入口': '“{name}” can hold at most {n} shortcuts',
  顺序没保存成功: 'Couldn’t save the order',
  顺序已保存: 'Order saved',
  移动没保存成功: 'Couldn’t save the move',
  '已移到「{name}」': 'Moved to “{name}”',
  '已置顶，浮在其他窗口上方': 'Pinned above other windows',
  已取消置顶: 'Unpinned',
  置顶设置没保存成功: 'Couldn’t save the pin setting',
  日期没保存成功: 'Couldn’t save the date',
  置顶浮窗: 'Pin widget',
  浮窗透明度: 'Widget opacity',
  不透明度: 'Opacity',
  浮窗不透明度: 'Widget opacity',
  '鼠标移入自动恢复 100%；0% 时完全隐形，把鼠标移回原位或按 Ctrl+Alt+D 可叫回':
    'Hover to return to 100%. At 0% the widget is invisible; move the pointer back or press Ctrl+Alt+D to bring it back.',
  收成一条: 'Collapse to one line',
  '收起浮窗（Esc）': 'Hide widget (Esc)',
  收起浮窗: 'Hide widget',
  '读取中…': 'Loading…',
  '{n} 条待办 · {m} 条灵感': '{n} tasks · {m} ideas',
  展开浮窗: 'Expand widget',
  '{m} 月': '{m}',
  '正在读取…': 'Loading…',
  '今天 {done} / {total}': 'Today {done} / {total}',
  ' · {n} 条已过期': ' · {n} overdue',
  今天没有排期: 'Nothing scheduled today',
  浮窗内容: 'Widget content',
  首页的应用与快捷入口: 'Home shortcuts and apps',
  应用: 'Apps',
  待办清单: 'Task list',
  '添加今天的待办；结尾写 18:00 可提醒': 'Add a task for today; end with 18:00 to get a reminder',
  添加: 'Add',
  '还没有待办，在上面加一条': 'No tasks yet. Add one above.',
  '{n} 条过期': '{n} overdue',
  '完成「{title}」': 'Complete “{title}”',
  标记完成: 'Mark complete',
  修改日期: 'Change date',
  设置日期: 'Set date',
  '{action}「{title}」的日期': '{action} the date of “{title}”',
  修改: 'Change',
  加日期: 'Add date',
  到点提醒时间: 'Reminder time',
  '留空表示只到日期，不提醒': 'Leave blank to set the date only, with no reminder',
  修改到点时间: 'Change reminder time',
  设置到点提醒时间: 'Set reminder time',
  '{action}「{title}」的到点时间': '{action} the reminder time of “{title}”',
  加时间: 'Add time',
  选择时间: 'Pick a time',
  '点开选择时间，也可以直接输入时和分': 'Open to pick a time, or type hours and minutes',
  选择提醒时间: 'Pick a reminder time',
  'HH:mm': 'HH:mm',
  手动输入提醒时间: 'Type a reminder time',
  常用时间: 'Common times',
  '每 5 分钟一档，也可以直接输入': 'Every 5 minutes, or type a time',
  小时: 'Hour',
  '完成这一次后自动生成下一次；提醒时间与到点提醒共用。':
    'The next occurrence is created when you complete this one. The reminder time is shared with the due reminder.',
  保存后取消原来的提前档位: 'Saving removes the old advance reminders',
  '每次到期当天按这个时间提醒。': 'Remind at this time on each due date.',
  设置循环规则与提醒时间: 'Set repeat rules and reminder time',
  '删除待办（移入回收站）': 'Delete task (move to Trash)',
  '删除「{title}」': 'Delete “{title}”',
  随手记灵感: 'Jot an idea',
  '刚想到什么？写一句就记下…': 'What’s on your mind? One line is enough…',
  写一条灵感: 'Write an idea',
  '保存灵感（Ctrl + Enter）': 'Save idea (Ctrl + Enter)',
  记下: 'Save',
  '还没有灵感，写一句试试': 'No ideas yet. Try writing one.',
  删除这条灵感: 'Delete this idea',
  '正在读取入口…': 'Loading shortcuts…',
  入口读取失败: 'Couldn’t load shortcuts',
  '{g} 组 · {n} 个入口': '{g} groups · {n} shortcuts',
  首页还没有快捷入口: 'No shortcuts on the home page yet',
  入口排版: 'Shortcut layout',
  '图标排版：一行多个，适合快速点': 'Grid layout: several per row, quick to tap',
  图标排版: 'Grid layout',
  '列表排版：显示说明，适合入口多时找': 'List layout: shows descriptions, easier when there are many',
  列表排版: 'List layout',
  '打开首页，添加或编辑快捷入口': 'Open the home page to add or edit shortcuts',
  管理: 'Manage',
  去首页添加入口: 'Add shortcuts on the home page',
  '分组 {name}': 'Group {name}',
  '「{title}」在本机没有关联，点击可重新选择程序':
    '“{title}” isn’t linked on this device. Click to choose the program again.',
  '「{title}」已不存在，可到首页重新设置': '“{title}” no longer exists. Reset it on the home page.',
  '打开「{title}」{sub}；拖动可调整位置': 'Open “{title}”{sub}; drag to rearrange',
  '打开{title}': 'Open {title}',
  本机未关联: 'Not linked on this device',
  放这里: 'Drop here',
  暂无入口: 'No shortcuts',
  '拖动可排序，拖到其他分组即可移动；改动会和首页同步':
    'Drag to reorder, or into another group to move. Changes sync with the home page.',
  '本地保存，自动同步': 'Saved locally, synced automatically',
  撤销刚才的删除: 'Undo the last delete',
  '打开主窗口（Ctrl+Alt+D 开关浮窗）': 'Open main window (Ctrl+Alt+D toggles the widget)',
  打开主窗口: 'Open main window',
  主窗口: 'Main window',
  'Ctrl+Alt+D 开关': 'Ctrl+Alt+D to toggle',
  拖动调整浮窗大小: 'Drag to resize the widget',

  // 锁屏与隐私
  已上锁: 'Locked',
  解锁后查看待办与灵感: 'Unlock to see tasks and ideas',
  解锁: 'Unlock',
  '主窗口已收起，解锁后继续查看待办与灵感': 'The main window is hidden. Unlock to see tasks and ideas again.',
  '密码不对。先深呼吸，再检查大小写和输入法。':
    'Incorrect password. Take a breath and check the letter case and input method.',
  '密码不对，再试一次。': 'Incorrect password. Try again.',
  解锁失败: 'Unlock failed',
  '新密码至少 {n} 位': 'The new password must be at least {n} characters',
  两次输入的新密码不一致: 'The two new passwords don’t match',
  重设失败: 'Reset failed',
  '复制失败，请手动抄写': 'Copy failed. Please write it down manually.',
  萤光笔记已锁定: 'Glimnote is locked',
  '萤火微光，记录细碎微小的灵感': 'A small glow for life’s tiny sparks',
  密码: 'Password',
  隐藏密码: 'Hide password',
  显示密码: 'Show password',
  '请稍等 {n} 秒': 'Please wait {n}s',
  '正在校验…': 'Checking…',
  '忘记密码？用恢复码重设': 'Forgot your password? Reset with a recovery code',
  '输入设置密码时抄下的恢复码（20 位，连字符可省略），再设一个新密码。':
    'Enter the recovery code you wrote down when setting the password (20 characters; hyphens optional), then choose a new password.',
  '恢复码，例如 K7M2Q-8XPA4-…': 'Recovery code, e.g. K7M2Q-8XPA4-…',
  恢复码: 'Recovery code',
  '新密码（至少 {n} 位）': 'New password (at least {n} characters)',
  新密码: 'New password',
  再输一次新密码: 'Enter the new password again',
  确认新密码: 'Confirm new password',
  '正在重设…': 'Resetting…',
  重设密码并解锁: 'Reset password and unlock',
  '返回，改用密码解锁': 'Back to password unlock',
  '密码已重设。这是新的恢复码，请抄下来保管——它只显示这一次。':
    'Password reset. This is the new recovery code — write it down; it will only be shown once.',
  '旧恢复码已经作废。恢复码和密码都丢失的话，只能清空本机数据重新开始。':
    'The old recovery code no longer works. If you lose both the code and the password, the only option is to clear local data and start over.',
  '我已保存，进入萤光笔记': 'I’ve saved it — open Glimnote',
  '密码只保存在这台设备上，不会上传；恢复码也不要放在同一台电脑的备忘录里。':
    'The password stays on this device and is never uploaded. Don’t keep the recovery code in a note on this same computer.',
  '隐私密码已关闭，所有隐私锁已解除': 'Privacy password turned off; all privacy locks were removed',
  '隐私密码至少 {n} 位': 'The privacy password must be at least {n} characters',
  两次输入的隐私密码不一致: 'The two privacy passwords don’t match',
  '隐私密码已修改，已重新上锁': 'Privacy password changed; locked again',
  隐私密码已设置: 'Privacy password set',
  操作失败: 'Something went wrong',
  设置隐私密码: 'Set privacy password',
  修改隐私密码: 'Change privacy password',
  关闭隐私密码: 'Turn off privacy password',
  隐私锁密码: 'Privacy lock password',
  '已设置{since}': 'Set{since}',
  ' · {date} 创建': ' · created {date}',
  未设置: 'Not set',
  '用于打开加了隐私锁的笔记和笔记本，和应用密码锁互相独立，不开启应用锁也能使用。':
    'Used to open notes and notebooks with a privacy lock. It’s independent of the app password lock, so it works even when that’s off.',
  '解锁后切到其他笔记或页面会自动重新锁上。锁列表和密码哈希会随 Git 同步，多台设备使用同一个隐私密码；笔记正文不会因此加密。':
    'Switching to another note or page locks it again automatically. The lock list and password hash sync through Git, so devices share one privacy password; note contents are not encrypted by this.',
  修改密码: 'Change password',
  设置密码: 'Set password',
  当前隐私密码: 'Current privacy password',
  先验证一下是你本人: 'First, confirm it’s you',
  '新隐私密码（至少 {n} 位）': 'New privacy password (at least {n} characters)',
  再输一次新隐私密码: 'Enter the new privacy password again',
  '关闭后，所有隐私锁会一并解除；笔记本身不会被删除。':
    'Turning it off removes all privacy locks; your notes themselves stay.',
  '请记牢：隐私密码忘记后，应用内将无法打开已锁内容。笔记文件本身不会丢失。':
    'Remember: if you forget the privacy password, locked content can’t be opened in the app. The note files themselves won’t be lost.',
  '处理中…': 'Working…',
  保存新密码: 'Save new password',
  确认关闭: 'Turn off',
  '已给这篇笔记加锁，离开后会自动重新上锁': 'This note is now locked; it will lock again when you leave',
  '已给这个笔记本加锁，离开后会自动重新上锁': 'This notebook is now locked; it will lock again when you leave',
  隐私锁已解除: 'Privacy lock removed',
  设置失败: 'Couldn’t set the password',
  请输入隐私密码: 'Enter the privacy password',
  '隐私密码不对，再试一次': 'Incorrect privacy password. Try again.',
  这篇笔记: 'this note',
  '先设置一个隐私密码，它独立于应用密码锁，不用开启应用锁。设置后立即锁定，离开当前笔记或页面会自动重新上锁。密码的盐和哈希会随 Git 同步，多台设备使用同一个隐私密码。':
    'First set a privacy password. It’s independent of the app password lock, so the app lock can stay off. The note is locked immediately, and locks again when you leave the current note or page. The password salt and hash sync through Git, so all devices share one privacy password.',
  '这台设备还没有隐私密码，无法验证这把锁。请先在「设置 → 安全」里设置隐私密码，或者连接仓库同步一次。':
    'This device has no privacy password yet, so this lock can’t be verified. Set one in Settings → Security, or sync the repository once.',
  '将给「{name}」加锁。': 'This will lock “{name}”. ',
  '将给笔记本「{name}」加锁。': 'This will lock the notebook “{name}”. ',
  '将给「{name}」加锁。加锁后默认就是锁住的，解锁一次只在当前笔记有效，切走会自动重新上锁。':
    'This will lock “{name}”. It starts locked; an unlock lasts only for the current note and it locks again when you switch away.',
  '将给笔记本「{name}」加锁，里面的笔记默认都需要隐私密码；离开这个笔记本后会自动重新上锁。':
    'This will lock the notebook “{name}”. Its notes will all need the privacy password, and it locks again when you leave the notebook.',
  '解除后，这篇笔记不再需要隐私密码。': 'After removing the lock, this note no longer needs the privacy password.',
  '解除后，笔记本「{name}」里的笔记不再需要隐私密码。':
    'After removing the lock, notes in “{name}” no longer need the privacy password.',
  '输入隐私密码后查看。离开当前笔记或页面会自动重新上锁。':
    'Enter the privacy password to view. It locks again when you leave the current note or page.',
  设置并锁定: 'Set and lock',
  开启: 'Enable',
  解除: 'Remove',
  '设置隐私密码（至少 {n} 位）': 'Set a privacy password (at least {n} characters)',
  再输一次隐私密码: 'Enter the privacy password again',
  输入隐私密码: 'Enter privacy password',
  '旧版隐私锁也可以用应用密码解锁；本机设置，不写进笔记文件。':
    'Older privacy locks can also be opened with the app password. This is a device setting and isn’t written into note files.',
  '锁列表和密码哈希会随 Git 同步到其他设备；笔记正文仍是明文。':
    'The lock list and password hash sync to other devices through Git; note contents stay plain text.',
  '验证中…': 'Verifying…',
  这篇笔记已锁定: 'This note is locked',
  '输入隐私密码后显示内容。离开这篇笔记或当前页面后会自动重新锁上。':
    'Enter the privacy password to show the content. It locks again when you leave this note or page.',
  返回列表: 'Back to list',
  解锁查看: 'Unlock to view',
  '密码锁已关闭，旧版隐私锁也一并解除': 'Password lock off; older privacy locks were also removed',
  密码锁已关闭: 'Password lock off',
  '密码已修改，旧恢复码已作废': 'Password changed; the old recovery code no longer works',
  密码锁已开启: 'Password lock on',
  密码锁: 'Password lock',
  '已开启{since}': 'On{since}',
  ' · {date} 设置': ' · set {date}',
  未开启: 'Off',
  '开启后，每次启动、以及关闭窗口后从托盘重新打开，都要先输入密码；点「立即锁定」可以随时锁上。':
    'Once on, you’ll need to enter the password at every launch and whenever you reopen from the tray. Use “Lock now” to lock at any time.',
  '锁定状态下也不能打开待办浮窗，需要回到这里解锁。密码只保存在这台设备上，不会同步到仓库。':
    'The tasks widget can’t open while locked; unlock here first. The password stays on this device and isn’t synced to the repo.',
  立即锁定: 'Lock now',
  关闭密码锁: 'Turn off password lock',
  当前密码: 'Current password',
  '关闭后启动、关窗重开都不再要密码；已设置的恢复码也随之作废。':
    'Once off, launching and reopening won’t ask for a password, and the existing recovery code stops working.',
  开启密码锁: 'Turn on password lock',
  '这串恢复码只显示这一次，请抄到纸上或密码管理器里':
    'This recovery code is shown only once — write it on paper or save it in a password manager',
  '忘记密码时，在锁屏页点「忘记密码？用恢复码重设」。恢复码和密码都丢失的话，只能清空本机数据重新开始。':
    'If you forget the password, choose “Forgot your password? Reset with a recovery code” on the lock screen. If both the code and password are lost, the only option is to clear local data and start over.',
  我已经抄下恢复码: 'I’ve written down the recovery code',
  完成: 'Done',
  '它能防什么、不能防什么': 'What it protects against — and what it doesn’t',
  '这是界面锁：别人打开你的电脑、或从托盘点开萤光笔记，都要先输密码才能看到内容。':
    'This is a UI lock: anyone opening your computer or Glimnote from the tray must enter the password before seeing anything.',
  '它不是加密——笔记文件在磁盘和仓库里仍是明文，能直接翻到文件的人可以绕过锁。':
    'It is not encryption — note files remain plain text on disk and in the repo, so anyone who can open the files can bypass the lock.',
  '快速捕获小窗不受影响，它只能新增内容，看不到已有笔记。':
    'The quick capture window is unaffected; it can only add content and can’t see existing notes.',

  // 待办回顾
  ' · 「日记」笔记本不存在，写入时会自动重建': ' · the "Diary" notebook is missing; it will be recreated',
  'AI 小结没生成，先导出清单': 'AI summary failed; exporting the list instead',
  'AI 总结并写入 · {n} 条': 'AI summary & write · {n}',
  'AI 总结待办': 'AI task summary',
  '{m}月{d}日': '{m}/{d}',
  '「附带 AI 小结」需要先配置模型服务；不配置也可以正常把待办写入日记。':
    '"AI summary" needs a model service configured; you can still write tasks to the daily note without one.',
  '今天的日记已存在，追加到末尾': "Today's diary exists; appending to the end",
  '今天还没有日记，会自动新建': 'No diary for today yet; one will be created',
  保存到: 'Save to',
  全选: 'Select all',
  '写入日记 · {n} 条': 'Write to diary · {n}',
  '写入日记…': 'Writing to diary…',
  '写入日记失败，请检查磁盘空间或权限': 'Failed to write to the diary. Check disk space or permissions.',
  '勾掉几条之后再来回顾，成果会更有分量。':
    'Check off a few tasks and come back — your progress will feel more substantial.',
  '勾选这段时间完成的待办，整理后追加到今天的日记，也可以让 AI 写一段小结。':
    "Pick the tasks you completed in this period and append them to today's diary. You can also have AI write a short summary.",
  去设置: 'Open settings',
  取消全选: 'Deselect all',
  '导出时附带 AI 小结': 'Include AI summary on export',
  导出选中: 'Export selected',
  已写入日记: 'Written to diary',
  '已完成 · 已选': 'Completed · selected',
  已导出: 'Exported',
  '已导出 {n} 条到本地': 'Exported {n} to a local file',
  '已追加 {n} 条到「{title}」': 'Appended {n} to "{title}"',
  '待办导出-{date}.md': 'tasks-export-{date}.md',
  打开日记: 'Open diary',
  '把勾选的待办（含备注）下载为 Markdown，不写入日记':
    'Download selected tasks (with notes) as Markdown; does not write to the diary',
  '文件保存在笔记库的以下位置：': 'The file is saved here in your note library:',
  '生成小结并写入…': 'Generating summary…',
  '笔记库/{path}': 'Note library/{path}',
  '还没有配置 AI 模型': 'No AI model configured',
  这段时间还没有完成的待办: 'No completed tasks in this period',
  '附带 AI 小结': 'Attach AI summary',
  '默认关闭；打开后根据完成的条目写 2–4 句小结，只放在这篇回顾里。':
    'Off by default; when on, AI writes a 2–4 sentence summary from the completed items, only in this recap.',
  '默认关闭；打开开关时会提醒先配置模型。': 'Off by default; turning it on will prompt you to configure a model first.',

  // 待办回收站 / 统计
  ' 最近连续记录了 {n} 天，保持住。': " You've written for {n} days in a row — keep it up.",
  '{label} · {notes} 篇 · {words} 字': '{label} · {notes} notes · {words} chars',
  '保留 30 天 · {n} 条': 'Kept for 30 days · {n}',
  '删除于 {time}': 'Deleted {time}',
  天: 'd',
  字: 'chars',
  '字。': 'characters.',
  已删除的待办: 'Deleted tasks',
  已经写下: "You've written",
  本周写过: 'Words this week',
  '清空任务回收站？': 'Empty the task trash?',
  '篇笔记，共': 'notes, totaling',
  累计字数: 'Total characters',
  '统计按笔记的最后修改日期归属；同一篇笔记在不同天修改会分别计入。所有计算只在本机完成，不会上传。':
    "Stats are counted by each note's last-modified date; edits on different days count separately. Everything is computed locally and never uploaded.",
  '这些待办会从所有设备上永久删除，无法恢复。':
    'These tasks will be permanently deleted on all devices and cannot be recovered.',
  连续记录: 'Writing streak',

  // 待办分类 / 到点提醒
  使用这个颜色: 'Use this color',
  '先到设置里配置 Webhook': 'Configure the webhook in settings first',
  '分类会写进待办文件，换设备同步后仍在。':
    'Categories are stored in the task file and stay after syncing to another device.',
  分类已删除: 'Category deleted',
  '分类已改名，相关待办一起更新': 'Category renamed; related tasks updated',
  删除分类: 'Delete category',
  '删除分类「{name}」？': 'Delete category "{name}"?',
  到点在桌面右下角提醒: 'A reminder will pop up at the bottom-right of the desktop',
  到点提醒: 'Reminder',
  不提醒: 'No reminder',
  到点时推送到这个群: 'Send to this group when due',
  取消提醒时间: 'Clear reminder time',
  同时通知: 'Also notify',
  已经有同名分类了: 'A category with this name already exists',
  待办分类: 'Task categories',
  换个颜色: 'Change color',
  提醒时间: 'Reminder time',
  '新建分类，回车保存': 'New category, press Enter to save',
  '未配置的渠道会打开「设置 → 通知」': 'Unconfigured channels open Settings → Notifications',
  点击改名: 'Click to rename',
  '点圆点换颜色，点名字改名；删除分类不会删掉里面的待办。':
    'Click the dot to change color, the name to rename. Deleting a category keeps its tasks.',
  管理待办分类: 'Manage task categories',
  设为今天: 'Set to today',
  设了具体时间才会响: 'A reminder fires only after a time is set',
  '还没有分类。在下面加一个，比如「工作」「家庭」「学习」。':
    'No categories yet. Add one below, e.g. Work, Family, Study.',
  '还没有截止日期，没法定时提醒。': 'No due date yet, so no reminder can be set.',
  '这个分类里还没有待办。': 'This category has no tasks yet.',
  '里面的 {n} 条待办会变成「未分类」，待办本身不会被删除。':
    'Its {n} tasks will become "Uncategorized"; the tasks themselves are kept.',

  // 日期与日历
  '{n} 天有记录': '{n} days with entries',
  '{title} · {n} 篇': '{title} · {n}',
  '{y}年{m}月': '{m}/{y}',
  上个月: 'Previous month',
  下个月: 'Next month',
  下周一: 'Next Monday',
  写这一天: 'Write this day',
  回到今天: 'Back to today',
  新建这一天的日记: 'Create a diary for this day',
  暂无记录: 'No entries',
  选择截止日期: 'Choose a due date',
  一: 'M',
  二: 'T',
  三: 'W',
  四: 'T',
  五: 'F',
  六: 'S',
  日: 'S',

  // 到点提醒调度
  '10 分钟后': 'Snooze 10 min',
  '{when} 到点': '{when} · due',
  关闭提醒: 'Dismiss reminder',
  发送失败: 'Send failed',
  '应用已锁定，解锁后查看详情': 'The app is locked. Unlock to see details.',
  待办到点提醒: 'Task due reminders',
  打开这条待办: 'Open this task',
  '有 1 条待办到时间了': '1 task is due',
  '有 1 条待办到时间了，点这里打开应用': '1 task is due. Click here to open the app.',
  '有 {n} 条待办到时间了': '{n} tasks are due',
  '有 {n} 条待办到时间了，点这里打开应用': '{n} tasks are due. Click here to open the app.',
  '萤光笔记 · 待办到点': 'Glimnote · Task reminder',

  // 待办详情
  'Markdown 文件': 'Markdown file',
  优先级: 'Priority',
  '保存中…': 'Saving…',
  '先到「设置 → 通知」配置{channel} Webhook': 'Configure the {channel} webhook in Settings → Notifications first',
  '先到「设置 → 通知 → 云端推送」开启': 'Turn it on in Settings → Notifications → Cloud push first',
  '先设到点时间，勾选的渠道才会生效；电脑关机或应用没运行时收不到':
    "Set a reminder time first; selected channels take effect then. No reminder if the computer is off or the app isn't running.",
  先设截止日期: 'Set a due date first',
  关联一篇笔记: 'Link a note',
  关联笔记: 'Linked note',
  再点一次取消分类: 'Click again to clear the category',
  '创建于 {date}': 'Created {date}',
  删除待办: 'Delete task',
  '到点后发送消息到配置的群；电脑关机或应用没运行时收不到':
    "Send a message to the configured groups when due. No reminder if the computer is off or the app isn't running.",
  到点时不再推送到这个群: 'Stop pushing to this group when due',
  到点时把提醒推送到这个群: 'Push the reminder to this group when due',
  取消完成: 'Mark as not done',
  '只到日期，不提醒': 'Date only, no reminder',
  备注: 'Notes',
  '完成于 {date}': 'Completed {date}',
  '已保存 {time}': 'Saved {time}',
  '已关联「{title}」': 'Linked to "{title}"',
  '归到「{name}」': 'Move to "{name}"',
  '或者在上面的输入框里加一条。': 'Or add one with the input above.',
  截止日期: 'Due date',
  打开关联笔记: 'Open linked note',
  打开笔记: 'Open note',
  未配置: 'Not configured',
  标记为已完成: 'Mark as done',
  标记为未完成: 'Mark as not done',
  '移除标签 #{tag}': 'Remove tag #{tag}',
  '补充细节、链接或下一步…': 'Add details, links, or next steps…',
  解除关联: 'Unlink',
  '设一个具体时间，到点会在右下角提醒并播放提示音':
    'Set a time to get a reminder with a chime at the bottom-right corner',
  选一条待办: 'Select a task',
  加入云端推送: 'Include in cloud push',
  不再参与云端推送: 'Exclude from cloud push',
  '先设截止日期，云端推送才有内容可推': 'Set a due date first; cloud push needs something to send',
  云端推送可能不稳定: 'Cloud push may be unreliable',
  '每天 {time} 额外推送一份从该时刻起 {hours} 小时内到期的待办汇总。':
    'Every day at {time}, send an extra digest of tasks due within {hours} hours from then.',
  云端推送说明: 'About cloud push',
  '推送失败？': 'Push failed?',
  '没收到推送时点这里，查看原因和刷新配置':
    'Click here if no push arrived to see possible causes and refresh the config',
  '云端推送不完全可靠。它借用的是 GitHub Actions 的免费定时任务：触发时间可能晚几分钟到几十分钟；仓库长期没有活动时，GitHub 可能悄悄暂停定时任务；摘要也只到上一次成功同步为止。请不要过度依赖，重要任务仍以本机到点提醒为准。':
    'Cloud push is not fully reliable. It relies on GitHub Actions’ free scheduled jobs: runs may be several minutes to tens of minutes late; if the repository stays inactive, GitHub may quietly pause the schedule; and the digest only reflects the last successful sync. Do not rely on it alone — keep the local reminder for important tasks.',
  '如果开启后一直没收到消息，可能是 GitHub 的定时任务被暂停或注册丢失。点下方「刷新配置」，应用会重新提交一次工作流，让 GitHub 重新登记；之后请关注下一次推送时间的消息。':
    'If no message arrives after enabling it, GitHub may have paused or dropped the schedule. Click "Refresh config" below: the app will recommit the workflow so GitHub registers the schedule again. Then watch for the next push time.',
  '刷新只会更新仓库里的工作流，不会改动待办、推送时间或 Webhook。':
    'Refreshing only updates the workflow in the repository; it does not touch your tasks, push time, or webhook.',
  '当前配置：每天 {time}（北京时间）推送 {hours} 小时内待办':
    'Current: daily at {time} (Beijing time), tasks due within {hours} h',
  修改配置: 'Edit settings',
  '云端推送总开关当前是关闭的，先到「设置 → 通知」开启。':
    'The cloud push switch is currently off. Turn it on in Settings → Notifications first.',
  刷新配置: 'Refresh config',
  让平台重新登记定时任务: 'Ask the platform to register the schedule again',
  云端推送还没开启: 'Cloud push is not on yet',
  '云端推送目前只支持 GitHub 仓库': 'Cloud push currently only supports GitHub repositories',
  '已更新工作流并开始同步，请关注下次推送（每天 {time}）':
    'Workflow updated and syncing. Watch for the next push (daily at {time}).',
  '工作流已更新，连接仓库并同步一次后才会生效':
    'The workflow was updated. Connect the repository and sync once for it to take effect.',
  '刷新失败，请稍后再试': 'Refresh failed. Please try again later.',
  当前平台不支持云端推送: 'Cloud push is not supported on this platform',
  '（已删除）': ' (deleted)',

  // 循环任务 / 提前提醒
  循环: 'Repeat',
  循环任务: 'Recurring task',
  循环设置: 'Repeat settings',
  '循环：{rule}': 'Repeat: {rule}',
  不循环: 'Does not repeat',
  每天: 'Daily',
  每周: 'Weekly',
  每月: 'Monthly',
  每年: 'Yearly',
  工作日: 'Workday',
  跳过节假日: 'Skip holidays',
  刷新节假日数据: 'Refresh holiday data',
  '刷新中…': 'Refreshing…',
  '节假日数据已刷新，覆盖到 {to} 年': 'Holiday data refreshed, now covering through {to}',
  '刷新失败，继续使用现有节假日表（可检查网络后再试）':
    'Refresh failed; keeping the current holiday table (check your network and try again)',
  '内置 {bFrom}–{bTo} 年节假日表；已手动刷新为 {from}–{to} 年（{updated}）。':
    'Built-in holiday table covers {bFrom}–{bTo}; manually refreshed to {from}–{to} ({updated}).',
  '内置 {from}–{to} 年节假日与调休补班表。':
    'Built-in Chinese holiday and make-up workday table for {from}–{to}.',
  '现有节假日表只覆盖到 {to} 年，已超出范围；超出部分先按周一至周五处理，建议刷新。':
    'The holiday table only covers through {to}, which is now in the past; dates beyond it fall back to Monday–Friday. Refreshing is recommended.',
  '开启后只在法定工作日重复：自动跳过周末与法定节假日，调休补班日照常；超出范围的年份按周一至周五处理。':
    'When on, repeats only on statutory workdays: weekends and public holidays are skipped, make-up workdays still count. Years outside the table fall back to Monday–Friday.',
  关闭跳过节假日: 'Turn off skip holidays',
  开启跳过节假日: 'Turn on skip holidays',
  未知日期: 'Unknown date',
  间隔: 'Interval',
  每: 'Every ',
  周期间隔: 'Repeat interval',
  '沿用 {time} 提醒': 'Reminder stays at {time}',
  '全天任务默认 09:00 提醒': 'All-day tasks remind at 09:00 by default',
  周几: 'Weekdays',
  至少选一天: 'Pick at least one day',
  每月哪一天: 'Day of month',
  每年哪个月: 'Month',
  每年哪一天: 'Day of year',
  '{n} 日': 'Day {n}',
  '{n} 月': 'Month {n}',
  最后一天: 'Last day',
  当月没有这一天时取月末: 'Falls back to the last day when the month is shorter',
  '2 月 29 日在平年落到 28 日': 'Feb 29 falls on Feb 28 in non-leap years',
  结束: 'Ends',
  永不结束: 'Never ends',
  清除结束日期: 'Clear end date',
  清除日期: 'Clear date',
  '结束日期不晚于当前截止日，完成后不会生成下一次。':
    'The end date is not after the current due date, so completing this will not create a next task.',
  提前提醒: 'Advance reminders',
  '提前 {n}': '{n} early',
  '提前提醒：{list}': 'Advance reminders: {list}',
  自定义分钟数: 'Custom minutes',
  自定义提前分钟数: 'Custom advance minutes',
  点击取消: 'Click to remove',
  '可多选；应用没开时错过多个档位，只会补发最接近现在的一档。':
    'Multiple allowed. If the app was closed and several were missed, only the nearest one is sent.',
  '规则会写进任务文件，换设备同步后仍在。':
    'The rule is stored in the task file and stays after syncing to another device.',
  '完成这一次后自动生成下一次；提前提醒可以同时开多个档位。':
    'Completing this occurrence creates the next one automatically. Several advance reminders can be enabled at once.',
  循环任务保留提醒时间: 'Recurring tasks keep a reminder time',
  跳过本次: 'Skip this time',
  结束循环: 'End repeat',
  已跳过: 'Skipped',
  '已跳过 · {date}': 'Skipped · {date}',
  '请输入 1–43200 之间的分钟数': 'Enter a number of minutes between 1 and 43200',
  '{when} · 提前 {n}提醒': '{when} · {n} early',

  // 灵感面板
  'Ctrl / ⌘ + 回车保存 · Esc 取消': 'Ctrl/⌘ + Enter to save · Esc to cancel',
  '{n} 条 → 合并成一篇，按时间排成清单': '{n} → merged into one note, ordered by time',
  '{n} 条未整理 · 本周记下 {w} 条': '{n} unorganized · {w} this week',
  '一条灵感 → 一条待办，先落在「待整理」': 'One idea → one task, placed in Inbox',
  '一条灵感 → 一篇笔记，放在 inbox': 'One idea → one note, placed in inbox',
  再记一条: 'Add another',
  删除这条转化记录: 'Delete this conversion record',
  '勾选几条灵感，合并成笔记或拆成待办，这里会留下记录':
    'Select a few ideas, merge them into a note or split into tasks; records appear here.',
  '勾选左侧的灵感，可以合并成一篇笔记，也可以一条条变成待办。整理完原文仍留在「已转化」。':
    'Select ideas on the left to merge into one note or turn them into tasks one by one. The originals stay under Converted.',
  取消选择: 'Clear selection',
  '取消全部选择（Esc）': 'Deselect all (Esc)',
  '只删除灵感里的记录，整理出来的笔记和待办都还在。':
    'Only the idea records are deleted; the resulting notes and tasks remain.',
  '回车记下 · Shift + 回车换行': 'Enter to save · Shift + Enter for a new line',
  '回车记下，Shift + 回车换行': 'Enter to save, Shift + Enter for a new line',
  '将生成 {n} 条待办': 'Will create {n} tasks',
  将生成一篇笔记: 'Will create a note',
  已转为待办: 'Converted to task',
  已转为笔记: 'Converted to note',
  已转化: 'Converted',
  已选: 'Selected',
  '已选 {n}': 'Selected {n}',
  '打开「{title}」': 'Open "{title}"',
  批量整理: 'Batch organize',
  '把刚才冒出来的念头写下来，不用管格式；攒几条再一起整理成笔记或待办':
    'Jot down a thought — no formatting needed. Collect a few, then turn them into notes or tasks.',
  搜索灵感: 'Search ideas',
  整理台: 'Organizer',
  '新的想法随时记，回头在「已转化」里还能找到它们': 'Capture new ideas anytime; find them later under Converted.',
  未命名灵感: 'Untitled idea',
  未整理: 'Unorganized',
  本周记下: 'This week',
  条: 'items',
  '正在读取灵感库…': 'Loading ideas…',
  没有匹配的灵感: 'No matching ideas',
  '清空已转化记录？': 'Clear converted records?',
  '灵感整理 · {m}月{d}日': 'Idea digest · {m}/{d}',
  灵感是写给自己的草稿: 'Ideas are drafts for yourself',
  点击修改: 'Click to edit',
  '点击文字就能改，不用打开任何面板': 'Click the text to edit — no panel needed',
  '用下方按钮选择整理方式；原文不会消失。': 'Use the buttons below to choose how to organize; the originals stay.',
  记下第一条: 'Save the first one',
  '试试更短的关键词，或清空搜索': 'Try a shorter keyword, or clear the search',
  转为待办: 'To task',
  转为笔记: 'To note',
  转化后还能打开原来的笔记或待办: 'After converting, you can still open the original note or task',
  '还有 {n} 条': '{n} more',
  还没有灵感: 'No ideas yet',
  还没有转化过: 'Nothing converted yet',
  '选中几条，一起整理': 'Select a few to organize together',
  选择这条灵感: 'Select this idea',
  都整理好了: 'All organized',
  '删 除': 'Delete',

  // 通用
  确认: 'Confirm',

  // 图片/选笔记/移动
  '「{title}」会移动到选中的笔记本': '"{title}" will move to the selected notebook',
  '关闭  Esc': 'Close  Esc',
  图片: 'Image',
  // 素材图组
  图组: 'Image group',
  图组详情: 'Image group details',
  按组: 'Groups',
  平铺: 'Flat',
  展示方式: 'View mode',
  组成图组: 'Create group',
  '至少选择两张图片才能组成图组': 'Select at least two images to create a group',
  '给图组起个名字': 'Give the group a name',
  '组成图组失败，请重试': 'Could not create the group. Please try again.',
  '已组成图组「{name}」': 'Created image group “{name}”',
  '把同一对象的不同角度、颜色或规格的图片关联在一起；一张图只属于一个组。':
    'Link images of the same item from different angles, colors, or specs together; each image belongs to one group only.',
  '已选 {n} 张图片；组内顺序按当前列表排列，之后还能拖动调整，第一张是封面。':
    'Selected {n} images. They keep the current order; you can drag to reorder later. The first image is the cover.',
  图组名称: 'Group name',
  '例如：新款耳机实拍': 'e.g. New earphones, real photos',
  整组说明: 'Group description',
  '这组图是什么、用在哪、主图选哪张…会跟着仓库同步，也能搜到':
    'What these images are, where they are used, which one is the main image… synced with the repository and searchable.',
  插入整组: 'Insert group',
  '把整组图片按顺序插入到《{name}》的正文末尾':
    'Insert the whole group in order at the end of “{name}”',
  查看封面: 'View cover',
  查看封面大图: 'View cover image',
  封面: 'Cover',
  '封面 · 第 1 张': 'Cover · 1st image',
  成员: 'Members',
  总大小: 'Total size',
  组内图片: 'Images in this group',
  '拖动或上下移动调整顺序，第一张是封面':
    'Drag or use the arrows to reorder; the first image is the cover',
  拖动排序: 'Drag to reorder',
  '查看这张图的详情': 'View this image’s details',
  '说明，如：正面 / 红色款 / 64GB': 'Note, e.g. front / red / 64GB',
  设为封面: 'Set as cover',
  移出图组: 'Remove from group',
  '组内至少两张，少一张就自动解散': 'A group needs at least two images; removing one would dissolve it',
  '整组被这些笔记引用': 'Referenced by these notes',
  解散图组: 'Dissolve group',
  '解散图组「{name}」？': 'Dissolve image group “{name}”?',
  '只会取消图片之间的关联，图片本身、备注和笔记里的链接都还在。':
    'This only removes the link between the images. The images, notes, and links in your notes stay intact.',
  '解散只会取消图片之间的关联，图片本身和笔记里的链接都还在。':
    'Dissolving only removes the link between images; the images and links in your notes stay intact.',
  '图组已解散，图片和笔记里的链接都还在': 'Group dissolved. Images and note links are unchanged.',
  '已把这张图移出图组': 'Removed this image from the group',
  '已把 {n} 张图插入到《{name}》的末尾': 'Inserted {n} images at the end of “{name}”',
  '这组图片没有可用的地址': 'These images have no usable address',
  '{n} 张图片': '{n} images',
  '图组 · {n} 张图片': 'Group · {n} images',
  '{n} 个图组': '{n} groups',
  '把同一对象的关联图片折叠成一个图组': 'Fold related images of the same item into one group',
  每张图片单独显示: 'Show every image separately',
  收起成员: 'Collapse members',
  展开成员: 'Expand members',
  选择整组: 'Select group',
  取消选择整组: 'Deselect group',
  '选择（按住 Shift 可连选一段）': 'Select (hold Shift to select a range)',
  取消全选当前筛选结果: 'Deselect all filtered results',
  '组成图组失败，请重新扫描素材库后再试':
    'Could not create the group. Rescan the asset library and try again.',
  '全选当前筛选结果（{n} 项）；也可以按住鼠标左键在缩略图上滑动连续选择':
    'Select all {n} filtered result(s). You can also hold the left mouse button and drag across thumbnails.',
  '查看图组「{name}」': 'View image group “{name}”',
  '把选中的图片组成一个图组，方便一起查看和插入笔记':
    'Group the selected images so you can view and insert them together',
  加入图组: 'Add to group',
  不加入图组: 'No group',
  加入已有图组: 'Add to an existing group',
  选择图组: 'Group',
  '{name}（{n} 张）': '{name} ({n} images)',
  '把选中的图片追加到已有图组末尾；原本在别的组里的图片会移过来。':
    'Append the selected images to an existing group. Images that already belong to another group will be moved here.',
  '已选 {n} 张图片，将追加到所选图组末尾。':
    '{n} image(s) selected; they will be appended to the end of the chosen group.',
  '原本在别的组里的图片会移过来，原图组不足两张时会自动解散。':
    'Images from other groups will be moved here. A group left with fewer than two images will be dissolved automatically.',
  '已把 {n} 张图片加入「{name}」': 'Added {n} image(s) to “{name}”',
  '这些图片已经都在该图组里了': 'These images are already in that group.',
  '只有图片才能加入图组': 'Only images can be added to an image group.',
  '还没有图组，先选中两张以上图片组成图组':
    'No image groups yet. Select at least two images and create a group first.',
  '把选中的图片加入已有图组，不用重新建组':
    'Add the selected images to an existing group without creating a new one',
  '加入图组失败，请重新扫描素材库后再试':
    'Could not add the images to the group. Rescan the asset library and try again.',
  // 素材库文件夹
  文件夹: 'Folder',
  '{n} 个文件夹': '{n} folders',
  文件夹详情: 'Folder details',
  文件夹名称: 'Folder name',
  所在文件夹: 'Parent folder',
  子文件夹: 'Subfolders',
  '{n} 个': '{n}',
  文件夹备注: 'Folder note',
  有备注: 'Has a note',
  文件夹设置: 'Folder settings',
  '编辑文件夹名称、备注和位置': 'Edit the folder name, note, and location',
  设为文件夹封面: 'Set as folder cover',
  在文件夹内上移一位: 'Move up one in folder',
  在文件夹内下移一位: 'Move down one in folder',
  '已把这张图设为文件夹封面': 'Set this image as the folder cover',
  '已在文件夹内上移一位': 'Moved up one position in the folder',
  '已在文件夹内下移一位': 'Moved down one position in the folder',
  '调整文件夹内顺序或设置封面：在图片上点右键。':
    'Reorder or set the cover from the right-click menu on an image.',
  拖动调整文件夹内顺序: 'Drag to reorder within the folder',
  '拖动图片右下角的把手可以调整顺序':
    'Drag the handle at the bottom-right of an image to reorder',
  '已调整文件夹内顺序': 'Reordered the folder',
  '在文件夹里拖动图片右下角的把手调整顺序；右键可设为封面。':
    'Drag the handle at the bottom-right of an image to reorder; right-click to set the cover.',
  清空筛选条件: 'Clear filters',
  文件夹内说明: 'Caption in folder',
  '如：正面 / 红色款 / 64GB（插入整组时作为图片说明）':
    'e.g. Front / Red / 64GB (used as the caption when inserting the whole folder)',
  '可选：这个文件夹放什么、用在哪…': 'Optional: what goes in this folder and where it is used…',
  '这个文件夹放什么、用在哪、主图选哪张…会跟着仓库同步，也能搜到':
    'What this folder holds, where it is used, which image is the cover… synced with the repository and searchable.',
  文件夹内图片: 'Images in this folder',
  移出文件夹: 'Remove from folder',
  删除文件夹: 'Delete folder',
  '删除文件夹「{name}」？': 'Delete folder “{name}”?',
  '删除后，里面的图片和子文件夹会移到上一级；图片本身和笔记里的链接都还在。':
    'Images and subfolders inside will move up one level. The images and links in your notes stay intact.',
  '文件夹里的图片和子文件夹会移到上一级；图片本身、备注和笔记里的链接都还在。':
    'Images and subfolders inside will move up one level. The images, notes, and links in your notes stay intact.',
  '文件夹已删除，图片和子文件夹已移到上一级':
    'Folder deleted. Images and subfolders moved up one level.',
  '已把这张图移出文件夹': 'Removed this image from the folder',
  管理文件夹: 'Manage folder',
  新建文件夹: 'New folder',
  新建子文件夹: 'New subfolder',
  '文件夹 {n}': 'Folder {n}',
  '在当前所在的这一层新建一个空文件夹': 'Create an empty folder at the current level',
  '至少选择一张图片才能新建文件夹': 'Select at least one image to create a folder',
  '给文件夹起个名字': 'Give the folder a name',
  '新建文件夹失败，请重新扫描素材库后再试':
    'Could not create the folder. Rescan the asset library and try again.',
  '已新建文件夹「{name}」': 'Created folder “{name}”',
  '把选中的图片放进一个新文件夹，方便一起查看和插入笔记':
    'Put the selected images into a new folder so you can browse and insert them together',
  '把选中的图片放进新文件夹；之后还能在里面继续建子文件夹。':
    'Put the selected images into a new folder. You can add subfolders inside it later.',
  '先建一个空文件夹，再往里放图片或建子文件夹。':
    'Create an empty folder, then add images or subfolders to it.',
  '已选 {n} 张图片；文件夹内顺序按当前列表排列，之后还能拖动调整，第一张是封面。':
    'Selected {n} images. They keep the current order and can be reordered later; the first image is the cover.',
  '文件夹可以多层嵌套，建好后点进去还能继续建子文件夹。':
    'Folders can be nested. Open one to create subfolders inside it.',
  '新文件夹会建在「{name}」里面。': 'The new folder will be created inside “{name}”.',
  当前文件夹: 'current folder',
  移入文件夹: 'Move to folder',
  '把选中的图片移入已有文件夹，不用重新建':
    'Move the selected images into an existing folder without creating a new one',
  '把选中的图片移到已有文件夹末尾；原本在别的文件夹里的图片会移过来。':
    'Move the selected images to the end of an existing folder. Images from other folders will be moved here.',
  选择文件夹: 'Choose a folder',
  '已选 {n} 张图片，将移到所选文件夹末尾。':
    '{n} image(s) selected; they will be moved to the end of the chosen folder.',
  '原本在别的文件夹里的图片会移过来，原文件夹本身保留。':
    'Images from other folders will be moved here; the original folders stay.',
  '已把 {n} 张图片移入「{name}」': 'Moved {n} image(s) into “{name}”',
  '这些图片已经都在该文件夹里了': 'These images are already in that folder.',
  '只有图片才能移入文件夹': 'Only images can be moved into a folder.',
  '还没有文件夹，先选中图片新建一个': 'No folders yet. Select images and create a folder first.',
  '移入文件夹失败，请重新扫描素材库后再试':
    'Could not move the images. Rescan the asset library and try again.',
  '移动文件夹失败，请稍后再试': 'Could not move the folder. Please try again later.',
  '已移动文件夹「{name}」': 'Moved folder “{name}”',
  '按文件夹浏览，文件夹可以多层嵌套': 'Browse by folder; folders can be nested',
  '全选当前这一层（{n} 张图片）；也可以按住鼠标左键在缩略图上滑动连续选择':
    'Select all {n} image(s) at this level. You can also drag across thumbnails with the left mouse button.',
  取消全选当前这一层: 'Deselect this level',
  返回上一级: 'Go up one level',
  素材库根目录: 'Asset library root',
  '{images} 张图片 · {folders} 个子文件夹': '{images} images · {folders} subfolders',
  '这个文件夹还是空的': 'This folder is empty',
  '可以选中图片后点「新建文件夹」，或在这里再建一个子文件夹。':
    'Select images and click “New folder”, or create a subfolder here.',
  选择整个文件夹: 'Select entire folder',
  取消选择整个文件夹: 'Deselect entire folder',
  进入这个文件夹: 'Open this folder',
  '查看文件夹「{name}」': 'View folder “{name}”',
  加入文件夹: 'Add to folder',
  不加入文件夹: 'No folder',
  '把文件夹移到另一个文件夹下；列表里不会出现它自己和子文件夹':
    'Move this folder under another folder. It and its subfolders are excluded from the list.',
  当前: 'Current',
  搜索笔记本: 'Search notebooks',
  搜索笔记标题或正文: 'Search note titles or content',
  收件箱: 'Inbox',
  没有匹配的笔记: 'No matching notes',
  '没有匹配的笔记本，换个关键词，或先在侧栏新建一个。':
    'No matching notebooks. Try another keyword, or create one in the sidebar.',
  '滚轮缩放 · 拖动查看 · 双击复原 · Esc 关闭': 'Scroll to zoom · drag to pan · double-click to reset · Esc to close',
  '移动只改变文件夹，历史版本与标签都会保留。': 'Moving only changes the folder; history and tags are kept.',
  缩小: 'Zoom out',
  重置: 'Reset',
  // 同步确认弹窗
  仍然继续: 'Continue anyway',
  '仍然继续（会删除云端文件）': 'Continue anyway (deletes cloud files)',
  '仓库里已经有同名文件，而且内容和本地这份不一样，所以没有直接覆盖。':
    'The repository already has files with the same name but different content, so they were not overwritten.',
  仓库里已经有笔记: 'The repository already has notes',
  先把本机笔记完整备份到: 'First back up all local notes to',
  '只在确定这些文件应该从云端删除时使用。提交后，其它设备同步时也会跟着删除。':
    'Use only if these files should really be deleted from the cloud. After committing, other devices will delete them too when syncing.',
  合并两边: 'Merge both sides',
  '合并两边（推荐）': 'Merge both sides (recommended)',
  '、再用仓库内容替换本机。适合这台电脑上的内容只是临时试用、以仓库为准的情况。':
    ", then replace local content with the repository. Use this when this computer's notes are just temporary and the repository should win.",
  强制覆盖: 'Force overwrite',
  '强制覆盖本地（自动备份）': 'Force overwrite local (auto-backup)',
  手动处理: 'Handle manually',
  '打开笔记所在目录，把本地这几篇改名或移走，再回来点「校验并连接」。':
    'Open the notes folder, rename or move these local files, then come back and click "Verify and connect".',
  '把缺少的文件按本地历史补回来，本机后来新增的笔记和应用原样保留。这是推荐做法。':
    'Restore missing files from local history; notes and apps added later on this machine are kept as is. This is recommended.',
  '本地有同名文件，内容不同': 'Local files with the same name differ',
  本地笔记目录像是被重置了: 'Your local notes folder looks reset',
  '本机和仓库的笔记都保留。同名但内容不同的文件会另存为「冲突副本」，两份都在。':
    'Keep both local and repository notes. Same-named files with different content are saved as a "conflict copy", so both remain.',
  '正在合并…': 'Merging…',
  '正在备份并覆盖…': 'Backing up and overwriting…',
  '正在恢复…': 'Restoring…',
  '正在继续…': 'Continuing…',
  '正在覆盖本地…': 'Overwriting local…',
  用仓库内容恢复本地: 'Restore local from repository',
  '用仓库内容恢复本地（推荐）': 'Restore local from repository (recommended)',
  '用仓库版本覆盖本地这几篇。覆盖前会自动导出 ZIP 备份，被覆盖的内容可以从备份找回。':
    'Overwrite these local files with the repository versions. A ZIP backup is exported automatically first, so overwritten content can be recovered.',
  用仓库覆盖本地: 'Overwrite local with repository',
  '用仓库覆盖本地（先备份）': 'Overwrite local with repository (back up first)',
  '这是本机第一次连接这个仓库，本机也有自己的内容。两种做法都会先保住数据，不会直接丢。':
    'This is the first time this machine connects to this repository, and it already has its own notes. Both options preserve your data first.',

  // 同步确认弹窗
  '，再用仓库内容替换本机。适合这台电脑上的内容只是临时试用、以仓库为准的情况。':
    ", then replace local content with the repository. Use this when this computer's notes are just temporary and the repository should win.",

  // 建仓库/合并冲突
  '两边都有改动，没法完全自动合并': 'Both sides changed; cannot fully auto-merge',
  '令牌校验通过，但账号 {owner} 下还没有 {repo}。': 'Token verified, but the account {owner} has no {repo} repository.',
  '以本机内容为准继续连接；仓库里同名的那一份会另存为「冲突副本」，两份都在。':
    'Continue with local content as the source of truth; the same-named repository copy is saved as a "conflict copy", so both remain.',
  保留本机: 'Keep local',
  '保留本机（推荐）': 'Keep local (recommended)',
  '先自动导出 ZIP 备份本机笔记，再用仓库内容替换本机。适合以云端为准的情况。':
    'Automatically export a ZIP backup of local notes, then replace local content with the repository. Use when the cloud should win.',
  '创建后会自动初始化并连接，之后的修改几秒内自动同步。':
    'It will be initialized and connected automatically; later edits sync within seconds.',
  创建私有仓库并连接: 'Create private repository & connect',
  '可以直接创建一个私有仓库。笔记只写进你自己的 {provider} 账号，别人看不到，也不经过我们的服务器。':
    'You can create a private repository now. Notes are written only to your own {provider} account; others cannot see them and they do not pass through our servers.',
  '打开笔记目录，把冲突文件改名或移走后，再回来点「校验并连接」。':
    'Open the notes folder, rename or move conflicting files, then come back and click "Verify and connect".',
  '正在保留本机…': 'Keeping local…',
  '正在创建…': 'Creating…',
  '正在连接…': 'Connecting…',
  '私有 · 免费': 'Private · Free',
  返回修改: 'Back to edit',
  还没有这个仓库: "This repository doesn't exist yet",
  '这个仓库里已经有内容，本机也保留着另一份历史（常见于换平台、换账号后连接到同名仓库）。本机笔记已经保存成提交，下面两种做法都不会丢数据。':
    'This repository already has content, and this machine keeps a separate history (common after switching platforms or accounts). Local notes are already saved as commits, and both options below preserve your data.',

  // 错误页
  '会清空本机的同步连接、密码与偏好设置，然后重启应用。笔记文件不会被删除，但这一步无法撤销，重置后需要重新连接 Git 仓库。':
    "This clears this machine's sync connections, password, and preferences, then restarts the app. Note files are not deleted, but this cannot be undone; reconnect the Git repository afterward.",
  打开日志目录: 'Open log folder',
  '正在重置…': 'Resetting…',
  '没能写入重置标记。可以打开日志目录查看原因，或先重新加载再试。':
    'Could not write the reset flag. Open the log folder for details, or reload and try again.',
  界面遇到了问题: 'Something went wrong',
  '确定要重置应用吗？': 'Reset the app?',
  确认重置并重启: 'Reset and restart',
  '笔记都保存在「设置 → 常规 → 笔记存储位置」显示的普通 Markdown 文件里，没有丢失。可以先重新加载；如果反复出现，重置本机配置通常就能恢复。':
    'Your notes are saved as plain Markdown files at the location shown in Settings → General → Notes location, and are not lost. Try reloading first; if it keeps happening, resetting local settings usually helps.',
  萤: 'G',
  重新加载: 'Reload',
  '重置只清空同步连接、密码与偏好，不会删除笔记；重置后重新连接 Git 仓库即可。':
    'Reset only clears sync connections, password, and preferences; notes are kept. Reconnect the Git repository afterward.',
  重置应用: 'Reset app',
  打开笔记本时遇到了问题: 'Ran into a problem opening your notebooks',
  '打开笔记本用时比平时久很多，界面可能卡住了。可以先重新加载界面；如果还是打不开，再重置本机配置。':
    'Opening your notebooks is taking much longer than usual, and the interface may be stuck. Try reloading the interface first; if it still will not open, reset the local app settings.',
  '打开笔记本时出错了。笔记都保存在本地的 Markdown 文件里，没有丢失。可以先重新加载界面；如果还是打不开，再重置本机配置。':
    'Something went wrong while opening your notebooks. Your notes are saved as local Markdown files and are not lost. Try reloading the interface first; if it still will not open, reset the local app settings.',
  重新加载界面: 'Reload interface',
  '启动超时：等待超过 10 秒仍未完成': 'Startup timed out: still not finished after 10 seconds',
  '重置失败，可以打开日志目录查看原因，或先重新加载再试。':
    'Reset failed. Open the log folder for details, or reload and try again.',

  // 通知设置
  通知设置已保存: 'Notification settings saved',
  本地通知设置已保存: 'Local notification settings saved',
  '{label} Webhook 地址': '{label} webhook URL',
  '{label} Webhook 已保存': '{label} webhook saved',
  '到点时先在桌面右下角提醒；配好下面的群机器人后，还可以在每条待办的「到点提醒」里勾选企业微信、飞书或钉钉，让提醒同时发到群里。Webhook 地址只保存在这台设备上，不会进 Git 仓库。':
    "When a task is due, a reminder appears at the bottom-right of the desktop. After configuring a group bot below, you can also check WeCom, Feishu, or DingTalk in each task's Reminder panel to send it to the group. Webhook URLs stay on this device and are never written to Git.",
  到点通知: 'Due reminders',
  通知方式: 'Notification type',
  本地通知: 'Local notifications',
  云端推送: 'Cloud push',
  使用前请了解这些限制: 'Things to know before enabling',
  开启云端推送: 'Turn on cloud push',
  关闭云端推送: 'Turn off cloud push',
  '云端推送已开启，正在同步配置': 'Cloud push on — syncing settings',
  云端推送已关闭: 'Cloud push off',
  '推送地址已保存，正在同步配置': 'Webhook saved — syncing settings',
  '推送地址已保存，开启「云端推送」后才会生效': 'Webhook saved. Turn on Cloud push for it to take effect.',
  推送地址已清空: 'Webhook cleared',
  展开候选模型: 'Show model suggestions',
  '已发送，去群里看看': 'Sent — check your group',
  已填写: 'Filled in',
  收起候选模型: 'Hide model suggestions',
  测试: 'Test',
  测试通知已发送: 'Test notification sent',
  看看有哪些模型: 'See available models',
  '网页版可能被浏览器的跨域策略拦住，发送失败时请改用桌面客户端。群机器人开启「加签」时，请直接把带签名的完整地址粘贴进来。':
    "The web version may be blocked by the browser's CORS policy; use the desktop client if sending fails. If the bot has signing enabled, paste the full signed URL.",
  企业微信: 'WeCom',
  飞书: 'Feishu',
  钉钉: 'DingTalk',
  '群聊右上角 → 群机器人 → 添加机器人，复制 Webhook 地址。':
    'Group chat top-right → Group bots → Add bot, then copy the webhook URL.',
  '群设置 → 群机器人 → 添加自定义机器人，复制 Webhook 地址。':
    'Group settings → Group bots → Add custom bot, then copy the webhook URL.',
  '群设置 → 智能群助手 → 添加机器人 → 自定义，复制 Webhook 地址。':
    'Group settings → Smart group assistant → Add bot → Custom, then copy the webhook URL.',

  // MCP 设置
  'AI 客户端（MCP）': 'AI clients (MCP)',
  'AI 读写的就是': 'AI reads and writes the Markdown inside',
  'WorkBuddy、Claude Desktop、Cursor 这类支持 MCP 的客户端，可以新建、修改、搜索笔记，建待办并打勾，不用打开萤光笔记窗口。':
    'MCP-capable clients such as WorkBuddy, Claude Desktop, and Cursor can create, edit, and search notes and create and check off tasks without opening Glimnote.',
  '{url} · 只监听本机': '{url} · local only',
  仅桌面端可用: 'Desktop only',
  '停止 MCP 服务': 'Stop the MCP service',
  停止服务: 'Stop service',
  '启动 MCP 服务': 'Start the MCP service',
  '启动服务，并随应用下次启动自动开启': 'Start the service and auto-start it next launch',
  '复制失败，请手动选中文字复制': 'Copy failed; select the text and copy manually',
  客户端配置: 'Client config',
  密码锁只挡界面: 'The password lock only guards the UI',
  打不开脚本文件夹: 'Could not open the script folder',
  '打开右侧开关后，客户端才能连上。': 'Turn on the switch on the right so clients can connect.',
  '操作失败：{msg}': 'Operation failed: {msg}',
  数据与权限: 'Data & permissions',
  服务已停止: 'Service stopped',
  服务未启动: 'Service not running',
  服务运行中: 'Service running',
  '正在切换…': 'Switching…',
  '粘进客户端的 MCP 设置后重启客户端即可；服务只监听本机回环地址，别的设备连不进来。':
    "Paste it into the client's MCP settings and restart the client. The service only listens on the local loopback address, so other devices cannot connect.",
  '网页版的数据在浏览器里，其它程序碰不到。':
    'In the web version, data lives in the browser and other programs cannot reach it.',
  脚本文件夹: 'Script folder',
  '让 AI 客户端直接读写笔记': 'Let AI clients read and write notes',
  '这段配置只在桌面版有效。': 'This config only works in the desktop app.',
  '里的 Markdown，改动同样会被 Git 同步。': ' — changes are also synced through Git.',
  '，MCP 直接读文件——笔记本机别长期放着不管。': ", and MCP reads files directly. Don't leave it unattended for long.",
  '让 AI 帮你接入': 'Let AI set it up',
  '把提示词发给 WorkBuddy 等能操作电脑的 AI，它会直接帮你把 MCP 配置加好。':
    'Send this prompt to WorkBuddy or another AI that can operate your computer; it will add the MCP config for you.',
  '请帮我把「萤光笔记」的 MCP 服务接入当前客户端。服务地址：{url}':
    'Please connect the Glimnote MCP service to the current client. Service URL: {url}',
  '把下面这项合并进客户端已有的 mcpServers，保留其他服务器，保存后重启客户端或重新加载 MCP：':
    'Merge the following entry into the client’s existing mcpServers, keep other servers, then save and restart or reload MCP:',
  '确认工具列表里出现 glimnote 的笔记、待办、灵感、日记工具。':
    'Confirm that glimnote tools for notes, tasks, ideas, and journals appear in the tool list.',
  '如果找不到，提醒我完全退出并重启客户端——多数客户端要重启才会加载新添加的 MCP。':
    'If they are missing, remind me to fully quit and restart the client — most clients only load a newly added MCP after a restart.',
  '如果你不能读写本机设置，直接告诉我该点哪里、把配置粘到哪里，不要编造文件路径。只修改 MCP 配置，不要改动我的笔记文件。':
    'If you cannot read or write local settings, tell me exactly where to click and what to paste — do not invent file paths. Only change the MCP configuration; do not modify my note files.',
  '注意：MCP 服务当前未运行。连接失败时，提醒我先在萤光笔记的「设置 → MCP」里打开服务开关。':
    'Note: the MCP service is not running. If connection fails, remind me to turn on the service switch in Glimnote → Settings → MCP.',

  // 同步引导/系统应用缺失
  'GitCode、Gitee 私有仓库免费': 'Free private repos on GitCode and Gitee',
  上次记录的位置: 'Last recorded location',
  以后不再提示: "Don't show again",
  '保存失败，请稍后再试。': 'Save failed. Try again later.',
  '免费把笔记同步到云端？': 'Sync your notes to the cloud for free?',
  '公司电脑、家里电脑接着写同一份笔记，本地照旧离线可用。':
    'Keep writing the same notes on work and home computers; everything still works offline.',
  去开启同步: 'Set up sync',
  只有你自己能看: 'Only you can see it',
  '当前环境不支持手动选择程序，请在桌面客户端里操作。':
    'This environment cannot pick programs manually; use the desktop app.',
  手动选择本机程序: 'Choose a local program',
  '手机号就能注册，国内直连，不用买服务器也不用折腾网络。':
    'Sign up with a phone number, connect directly in China — no server purchase or network fiddling.',
  '找不到「{title}」': 'Cannot find "{title}"',
  找不到这个系统应用: 'System app not found',
  改完几秒自动同步: 'Syncs seconds after each edit',
  '检查失败，请稍后再试。': 'Check failed. Try again later.',
  '笔记现在只保存在这台电脑上。连一个免费的私有仓库，换电脑、重装系统都不用担心丢失。':
    "Your notes are only on this computer now. Connect a free private repository and you won't lose them when changing computers or reinstalling.",
  '笔记直接写进你的私有仓库；如果仓库是公开的，连接前会先提醒你改为私有。':
    "Notes go straight into your private repository; if it's public, we'll remind you to make it private before connecting.",
  '系统应用只保存在这台电脑上。换电脑、卸载或移动了安装位置后，原来的路径就失效了。':
    'System apps are stored on this computer only. After changing computers, uninstalling, or moving the install location, the old path no longer works.',
  '请先安装这个应用；装好了可以点「重新检查」。如果程序换了位置，点「手动选择本机程序」重新关联，入口的名称和分组不会变。':
    'Install the app first, then click "Check again". If it moved, click "Choose a local program" to relink; the entry\'s name and group stay the same.',
  '还是没找到这个程序。请先安装它，或点「手动选择本机程序」。':
    'Still can\'t find this program. Install it first, or click "Choose a local program".',
  '这个文件不能作为快捷入口，请选择 .exe / .lnk / .app 程序。':
    "This file can't be used as a shortcut. Choose an .exe / .lnk / .app program.",
  重新检查: 'Check again',
  '（没有记录路径）': '(no path recorded)',

  // 应用信息表单
  一句话说明: 'One-line description',
  '保存失败，稍后再试': 'Save failed. Try again later.',
  名称: 'Name',
  '名称、说明和外观会同步到首页入口，不会改动应用代码。':
    'Name, description, and appearance sync to the home entry without changing app code.',
  图标: 'Icon',
  它会出现在入口卡片的副标题里: 'Shown as the subtitle on the home card',
  应用信息: 'App info',
  应用名称不能为空: 'App name cannot be empty',
  '建议 2–12 个字': '2–12 characters recommended',
  颜色: 'Color',

  // 应用数据 / 快速捕获 / 到点提醒
  'Ctrl + Enter 保存 · Esc 关闭': 'Ctrl + Enter to save · Esc to close',
  '{n} 个键': '{n} keys',
  '「{name}」的数据': 'Data for "{name}"',
  '两台设备同时改数据时，后同步的一方会覆盖同一份 data.json；应用数据适合放偏好、历史记录这类可以整体替换的内容。':
    'If two devices change data at the same time, the later sync overwrites that same data.json. App data suits preferences and history-style content that can be replaced as a whole.',
  '保存到灵感，自动同步': 'Save to ideas, synced automatically',
  '保存失败：{msg}': 'Save failed: {msg}',
  再点一次清空: 'Click again to clear',
  写点什么再保存: 'Write something first',
  '刚才想到了什么？先记下来，稍后再整理。': 'What just came to mind? Jot it down, sort it out later.',
  '存在仓库的 apps/{id}/data.json，跟随同步到云端和其他设备；应用代码本身读不到笔记或令牌。':
    'Stored at apps/{id}/data.json in the repository and synced to the cloud and your other devices. App code cannot read your notes or tokens.',
  '导出 JSON': 'Export JSON',
  '已存入灵感（网页预览模式）': 'Saved to ideas (web preview mode)',
  已导出应用数据: 'App data exported',
  '已清空「{name}」的数据': 'Cleared data for "{name}"',
  应用数据: 'App data',
  '待办提醒 · 萤光笔记': 'Task reminders · Glimnote',
  快速捕获: 'Quick capture',
  '快速捕获 · 萤光笔记': 'Quick capture · Glimnote',
  打开应用: 'Open app',
  数据: 'data',
  '清空中…': 'Clearing…',
  清空失败: 'Failed to clear',
  清空数据: 'Clear data',
  '还有 {n} 个键，导出后可以看完整内容。': '{n} more keys — export to see the full content.',
  '这个应用还没有保存过数据。应用里录入的内容会自动出现在这里。':
    'This app has not saved any data yet. Anything you enter inside the app will appear here automatically.',

  // 分组 / 历史版本 / 工作区 / 目录 / 代码块 / 表格
  '{y}年{date}': '{date}, {y}',
  '「{title}」· 最近 {n} 份快照，最多保留 40 份': '"{title}" · last {n} snapshots, up to 40 kept',
  '代码有语法问题，没能格式化': 'The code has syntax issues and could not be formatted',
  '代码有语法问题，没能格式化：{msg}': 'The code has syntax issues and could not be formatted: {msg}',
  使用中: 'In use',
  '例如：工作、学习、常用工具': 'e.g. Work, Study, Everyday tools',
  '例如：工作笔记 / 家人的笔记': 'e.g. Work notes / Family notes',
  保存失败: 'Save failed',
  '先给工作区起个名字，比如「工作」或「家人」': 'Give the workspace a name first, such as "Work" or "Family"',
  '关闭目录  Ctrl+Shift+O': 'Close outline  Ctrl+Shift+O',
  '分组只影响首页的摆放，不会改变笔记的笔记本。':
    "Groups only change the layout on Home; they do not change a note's notebook.",
  分组名称不能为空: 'Group name cannot be empty',
  切换: 'Switch',
  切换到这个工作区: 'Switch to this workspace',
  切换失败: 'Failed to switch',
  '切换工作区？': 'Switch workspace?',
  '列 1': 'Column 1',
  '列 2': 'Column 2',
  '列 3': 'Column 3',
  '列 {n}': 'Column {n}',
  创建失败: 'Failed to create',
  创建并切换: 'Create and switch',
  删除分组: 'Delete group',
  '删除分组「{name}」': 'Delete group "{name}"',
  删除整张表格: 'Delete entire table',
  删除这一列: 'Delete this column',
  删除这一行: 'Delete this row',
  加一列: 'Add a column',
  加一行: 'Add a row',
  '即将切换到「{name}」。应用会重新载入一遍，编辑中的内容会先保存；当前工作区的笔记不会被删除，之后还可以切回来。':
    'Switching to "{name}". The app will reload; unsaved edits are saved first. Notes in the current workspace will not be deleted, and you can switch back later.',
  '在格子里直接打字，需要几行几列就加几行几列；确定后才会写进笔记。':
    'Type directly in the cells; add rows and columns as needed. Nothing is written to the note until you confirm.',
  在资源管理器中打开: 'Show in file manager',
  '在这里粘贴代码，例如：{code}': 'Paste code here, for example:{code}',
  '存放位置：{path}': 'Location: {path}',
  已按代码规范排好: 'Formatted to the style guide',
  已有工作区: 'Existing workspaces',
  '平台 · 账号/仓库（三者都相同才是同一份笔记）':
    'Platform · account/repository (all three must match for the same notes)',
  当前正在使用: 'Currently in use',
  '当前正文不会被直接覆盖，恢复后会生成一份新快照。':
    'The current text is not overwritten; restoring creates a new snapshot.',
  恢复这个版本: 'Restore this version',
  '按该语言的通用规范重新缩进、换行': 'Re-indent and wrap using the common style for this language',
  插入代码块: 'Insert code block',
  '插入后就是一个正常的代码块，随时可以在编辑区里改': 'It becomes a normal code block you can edit anytime',
  插入表格: 'Insert table',
  '文档 / glimnote-workspaces / 按名称自动创建': 'Documents / glimnote-workspaces / created automatically by name',
  新建工作区: 'New workspace',
  未关联仓库: 'No repository',
  格式化: 'Format',
  '每个工作区都有独立的笔记文件夹、云端仓库、令牌、日志和界面设置。同一台电脑多人使用，或想分开工作和私人笔记时，各用一个工作区。':
    'Each workspace has its own notes folder, cloud repository, tokens, logs, and UI settings. Use one workspace per person on a shared computer, or to keep work and personal notes apart.',
  目录: 'Outline',
  '移到「{target}」': 'Move to "{target}"',
  第一个分组: 'first group',
  '第一行是表头，会显示成加粗的一行': 'The first row is the header and renders bold',
  '继续编辑，内容变化后大约每 90 秒会留下一份快照。所有快照都保存在本地，不依赖网络。':
    'Keep editing; once content changes, a snapshot is kept roughly every 90 seconds. All snapshots stay local and need no network.',
  编辑分组: 'Edit group',
  编辑表格: 'Edit table',
  '该语言暂不支持精排，只清理行尾空格与多余空行':
    'This language is not fully supported; only trailing spaces and extra blank lines are cleaned',
  还没有历史版本: 'No versions yet',
  '还没有标题。用 # 写小标题，这里会自动生成目录。':
    'No headings yet. Write headings with # and the outline builds automatically.',
  '这个分组里有 {n} 个入口。可以只删除分组、把入口移到「{target}」，也可以连同入口一起删除。':
    'This group has {n} entries. You can delete just the group and move its entries to "{target}", or delete the entries too.',
  这个语言暂时只能整理空白: 'Only whitespace can be tidied for this language',
  连同入口删除: 'Delete entries too',
  '选好语言，把代码粘贴进来；点「格式化」可以自动整理缩进，满意了再插入。':
    'Pick a language and paste your code. "Format" tidies the indentation; insert when it looks right.',
  '选择一个版本，这里会显示当时的内容。': 'Select a version to see its content here.',
  '选择文件夹…': 'Choose folder…',

  // 预览与右键菜单
  'AI 润色选中文字': 'AI polish selection',
  '{name}（附件缺失）': '{name} (attachment missing)',
  '切回编辑模式，写下第一句话。': 'Switch back to editing and write the first sentence.',
  剪切: 'Cut',
  剪贴板里没有文字: 'There is no text in the clipboard',
  加粗: 'Bold',
  应用预览: 'App preview',
  '插入链接…': 'Insert link…',
  斜体: 'Italic',
  '查找…': 'Find…',
  '标注画布：在预览上拖动即可画圈或箭头': 'Annotation canvas: drag on the preview to draw a circle or arrow',
  '标题 1': 'Heading 1',
  '标题 2': 'Heading 2',
  '标题 3': 'Heading 3',
  '正在下载附件「{name}」': 'Downloading attachment "{name}"',
  '没能写入剪贴板，请按 Ctrl+C': 'Could not write to the clipboard — press Ctrl+C',
  '没能写入剪贴板，请按 Ctrl+X': 'Could not write to the clipboard — press Ctrl+X',
  '浏览器不允许读取剪贴板，请按 Ctrl+V 粘贴': 'The browser does not allow clipboard access — press Ctrl+V to paste',
  粘贴: 'Paste',
  只粘贴文本: 'Paste text only',
  剪贴板里没有可粘贴的内容: 'Nothing to paste',
  这篇笔记还是空的: 'This note is still empty',
  附件: 'attachment',
  附件不存在或已损坏: 'The attachment is missing or damaged',

  // 小应用浮窗与小条
  '{name} · 萤光笔记': '{name} · Glimnote',
  '关闭 {name}': 'Close {name}',
  关闭窗口: 'Close window',
  '只影响当前应用；鼠标在窗口里保持 100%，移出后按这个值变透明，最低 20%':
    'Affects only this app. It stays fully opaque while the pointer is inside and fades to this value when the pointer leaves; minimum 20%.',
  小应用: 'Mini app',
  '小应用 · 萤光笔记': 'Mini app · Glimnote',
  '小应用小条 · 萤光笔记': 'Mini app dock · Glimnote',
  '应用代码读不到了，可能已被删除或同步覆盖。':
    'The app code is unreadable; it may have been deleted or overwritten by sync.',
  '打开 {name}': 'Open {name}',
  收进底部小条: 'Minimize to dock',
  '正在打开应用…': 'Opening app…',
  窗口不透明度: 'Window opacity',
  窗口透明度: 'Window transparency',
  置顶窗口: 'Pin window',
  读取应用失败: 'Failed to load the app',
  '这个应用已经不在了，可能被删除或同步覆盖。回到主窗口的首页可以重新创建。':
    'This app no longer exists — it may have been deleted or overwritten by sync. Recreate it from Home in the main window.',
  '这个应用已经不在了，可能被删除或同步覆盖。':
    'This app no longer exists — it may have been deleted or overwritten by sync.',
  最小化: 'Minimize',
  '用 AI 修改': 'Edit with AI',
  '用 AI 修改这个应用': 'Edit this app with AI',
  最小化的小应用: 'Minimized mini apps',
  '恢复「{name}」': 'Restore “{name}”',
  重新加载应用: 'Reload app',
  '隔离沙箱运行，可以联网，但读不到笔记和令牌；应用数据保存在仓库里，随同步上云。':
    'Runs in an isolated sandbox: it can access the network but cannot read your notes or tokens. App data is stored in the repository and synced to the cloud.',

  // AI 生成器后台任务
  '生成中 · {n}s': 'Generating · {n}s',
  '已自动保存 · 点开继续': 'Auto-saved · open to continue',
  '没保存成功 · 点开处理': 'Save failed · open to resolve',
  '生成失败 · 点开重试': 'Generation failed · open to retry',
  '待继续 · 点开编辑': 'Paused · open to edit',
  '后台 AI 生成任务': 'Background AI generation tasks',
  后台任务: 'Background tasks',
  回到生成器: 'Back to generator',
  '停止生成（保留窗口）': 'Stop generating (keep window)',
  '关闭（会先问你）': 'Close (will ask first)',
  生成还在进行: 'Generation in progress',
  '「{label}」还在生成': '"{label}" is still generating',
  '已经用了 {n} 秒。现在关掉会中断这次生成；': '{n} seconds elapsed. Closing now will interrupt this generation;',
  '选择「继续生成」就留在后台接着跑，完成后会在桌面右下角提醒你。':
    'Choose "Continue generating" to keep it running in the background. You\'ll be notified in the bottom-right corner when it finishes.',
  '也可以最小化到后台，写别的、去别的页面都行，完成后会在桌面右下角提醒你。':
    "Or minimize to the background and write or browse elsewhere; you'll be notified in the bottom-right corner when it finishes.",
  '这一轮生成结果还没出来，关掉会中断；已经自动保存过的版本不受影响。':
    'This round has not finished; closing will interrupt it. Previously auto-saved versions are unaffected.',
  继续等待: 'Keep waiting',
  停止并关闭: 'Stop and close',
  继续生成: 'Continue generating',
  最小化后台继续: 'Minimize and keep running',

  // AI 小应用生成器与标注
  ' 有 {n} 处小提示：{list}。': ' {n} minor notes: {list}.',
  'AI 小应用任务已结束': 'AI mini app task finished',
  'AI 小应用已生成并保存': 'AI mini app generated and saved',
  'AI 小应用已生成，但没保存成功': 'AI mini app generated but could not be saved',
  'AI 小应用没能生成': 'AI mini app could not be generated',
  'AI 小应用生成器': 'AI mini app generator',
  'Enter 发送 · Shift + Enter 换行': 'Enter to send · Shift + Enter for a new line',
  '{err} 点这里回到生成器重试。': '{err} Click here to return to the generator and retry.',
  '{err} 点这里处理。': '{err} Click here to resolve.',
  '{msg}。如果是生成整页小应用等到超时，可以到设置里把「最大输出 tokens」调小一些（写得短、更快返回），或换一个更快的模型。':
    '{msg}. If a full-page app keeps timing out, lower "Max output tokens" in Settings (shorter output returns faster) or switch to a faster model.',
  '{name}（自动新建）': '{name} (created automatically)',
  '{n} 个文件合并成 1 个 HTML': '{n} files merged into 1 HTML file',
  '{n} 处标注': '{n} annotations',
  '、': ', ',
  '「{name}」已保存到首页，点这里继续调整。': '"{name}" is saved to Home. Click here to keep adjusting.',
  '下载 HTML 备份': 'Download HTML backup',
  '你已经保存了 {n} 个 AI 应用': 'You have saved {n} AI mini apps',
  保存到首页: 'Save to Home',
  '保存当前版本；生成成功时会自动保存': 'Save the current version; successful generations are saved automatically',
  修改名称: 'Rename',
  '先描述一个小工具，或者从左边挑一个例子开始。': 'Describe a small tool, or start from an example on the left.',
  '内容比较长，模型仍在输出': 'The content is long; the model is still generating',
  '切换到后台任务（还有 {n} 个）': 'Switch to background tasks ({n} more)',
  '切换到后台任务，还有 {n} 个': 'Switch to background tasks, {n} more',
  '单文件 HTML': 'single-file HTML',
  历史版本: 'Version history',
  '历史版本（{n}）': 'Version history ({n})',
  '发送修改要求时会一起交给 AI，优先处理这些位置': 'Sent to the AI with your changes; these spots are handled first',
  '右侧预览已经更新，可以继续提要求，或者直接在预览上标注要改的位置。':
    'The preview on the right is updated. Ask for more changes, or annotate the spots to change right on the preview.',
  在右侧预览上拖动绘制: 'Drag on the preview to draw',
  在预览上标注: 'Annotate the preview',
  '已下载 HTML 备份': 'HTML backup downloaded',
  '已保存 v{version}': 'Saved v{version}',
  '已保存「{name}」v{version}': 'Saved "{name}" v{version}',
  '已保存「{name}」，入口已放到首页': 'Saved "{name}"; the entry is on Home',
  '已停止这次生成。改一下描述可以重新发送，之前生成的内容还在。':
    'Generation stopped. Adjust the description and send again; what was generated is still here.',
  '已导入「{name}」：{summary}（{size}KB）。右侧可以直接试运行，点标题旁的铅笔可以改名；确认没问题后点「保存到首页」。{warnings}':
    'Imported "{name}": {summary} ({size} KB). Try it directly on the right, and use the pencil next to the title to rename. When it looks right, click "Save to Home".{warnings}',
  '已引用 {n} 处预览标注': 'Referenced {n} preview annotations',
  '已恢复到 {at} 的版本，并保存为 v{version}。恢复前的版本仍在历史里，随时可以再换回去。':
    'Restored the version from {at} and saved it as v{version}. The previous version remains in history, so you can switch back anytime.',
  '已恢复并保存为 v{version}': 'Restored and saved as v{version}',
  '已自动保存「{name}」v{version}': 'Auto-saved "{name}" v{version}',
  '已自动保存为 v{version}，入口已放到首页，误关也能找回来。':
    'Auto-saved as v{version}; the entry is on Home, so you can find it again if closed by mistake.',
  '已载入「{name}」v{version}。右侧是当前版本，描述你想改的地方；只想改某一小块时，点右上角「标注」，直接在预览上圈出来再发送。':
    'Loaded "{name}" v{version}. The current version is on the right; describe what you want changed. To change just one spot, click "Annotate" in the top-right and circle it on the preview before sending.',
  '应用已经生成，但自动保存失败：{err}。可以点右上角「保存」重试。':
    'The app was generated but auto-save failed: {err}. Click "Save" in the top-right to retry.',
  '应用没有通过安全检查，暂时不能保存。': 'The app did not pass the safety check and cannot be saved for now.',
  '当前版本已经保存，不用重复保存': 'The current version is already saved',
  '想做个小工具？': 'Build a small tool?',
  按预览标注修改: 'Change according to the preview annotations',
  '描述你想要的工具、功能和交互…': 'Describe the tool, features, and interactions you want…',
  '描述想要的工具，AI 会生成一个单文件应用，保存在笔记仓库里，随时从首页打开。不满意可以继续对话修改，也可以在预览上画圈标注。':
    'Describe the tool you want and the AI will generate a single-file app, saved in your notes repository and openable from Home anytime. Keep chatting to refine it, or circle spots on the preview.',
  '描述要改的地方，例如：按钮再大一点，历史记录移到右侧':
    'Describe what to change, e.g. make the buttons bigger and move history to the right',
  撤销最后一处: 'Undo last annotation',
  放到分组: 'Group',
  '最多保留最近 10 个版本（只存在这台电脑）。恢复会立即保存为新版本，当前版本仍留在历史里。':
    'Keeps the latest 10 versions (on this computer only). Restoring saves immediately as a new version; the current version stays in history.',
  最小化到后台: 'Minimize to background',
  '最小化到后台（生成会继续）': 'Minimize to background (generation continues)',
  标注: 'Annotate',
  标注缩略图: 'Annotation thumbnail',
  标注预览: 'Annotate preview',
  正在标注: 'Annotating',
  正在理解你的需求: 'Understanding your request',
  正在生成界面与交互逻辑: 'Generating the UI and interactions',
  '沙箱运行 · 可以联网，但读不到笔记和密钥': 'Sandboxed · network access allowed, but no access to notes or keys',
  清除全部: 'Clear all',
  清除全部标注: 'Clear all annotations',
  '生成失败，请稍后再试': 'Generation failed; please try again later',
  生成应用后可以在预览上标注: 'Annotate the preview after an app is generated',
  '用一句话，做一个属于自己的小工具': 'Describe it in one sentence and build your own small tool',
  '继续修改「{name}」': 'Continue editing "{name}"',
  '解锁后可回到生成器查看结果。': 'Unlock to return to the generator and see the result.',
  调整输出上限: 'Adjust output limit',
  '这一版和 v{version} 完全一样，没有新增版本。': 'This version is identical to v{version}; no new version was added.',
  这一版已经保存过了: 'This version is already saved',
  这个历史版本读不到了: 'This historical version can no longer be read',
  退出标注: 'Exit annotation',
  '通常需要 10–40 秒；可以最小化到后台，完成后会在右下角提醒你':
    "Usually takes 10–40 seconds. You can minimize it to the background; you'll be notified in the bottom-right corner when it finishes.",
  重新加载预览: 'Reload preview',
  重试这一轮: 'Retry this round',
  预览: 'Preview',
  预览会出现在这里: 'Your preview will appear here',
  预览标注缩略图: 'Preview annotation thumbnail',
  '；画好后在左侧描述要改成什么样，发送时标注会一起交给 AI。':
    '. When done, describe the desired result on the left; annotations are sent to the AI along with your message.',
  科学计算器: 'Scientific calculator',
  '做一个科学计算器，支持四则运算、括号、三角函数、平方根和百分比，保留最近 8 条计算历史。':
    'Build a scientific calculator supporting arithmetic, parentheses, trigonometric functions, square root, and percentages, keeping the last 8 calculations.',
  'JSON 格式化': 'JSON formatter',
  '做一个 JSON 格式化工具：粘贴 JSON 后可以格式化、压缩，出错时显示具体位置和原因，并能一键复制结果。':
    'Build a JSON formatter: paste JSON to format or minify it, show the exact position and cause on errors, and copy the result with one click.',
  单位换算: 'Unit converter',
  '做一个单位换算器，支持长度、重量、温度、面积、数据存储五类单位互换，输入一个值实时显示所有结果。':
    'Build a unit converter for length, weight, temperature, area, and data storage; entering one value shows all conversions in real time.',
  番茄钟: 'Pomodoro timer',
  '做一个番茄钟：25 分钟专注 + 5 分钟休息，可以开始、暂停、重置，显示剩余时间和当前阶段，结束时播放一段简短的提示音（用 Web Audio 合成，不要外部音频）。':
    'Build a Pomodoro timer: 25-minute focus plus 5-minute breaks, with start, pause, and reset, showing the remaining time and current phase, and playing a short chime at the end (synthesize with Web Audio; no external audio).',
  'Base64 编解码': 'Base64 codec',
  '做一个 Base64 / URL 编解码工具，支持中文，输入时实时转换，带复制按钮和清空按钮。':
    'Build a Base64 / URL encoder-decoder that supports Chinese, converts in real time as you type, and has copy and clear buttons.',
  正则测试: 'Regex tester',
  '做一个正则表达式测试器：输入正则和测试文本，高亮所有匹配项，显示匹配数量和捕获组，支持常用标志位。':
    'Build a regular expression tester: enter a regex and test text, highlight all matches, show the match count and capture groups, and support common flags.',
  画笔: 'Pen',
  '按住拖动，画出任意线条': 'Press and drag to draw freeform lines',
  箭头: 'Arrow',
  '从起点拖到终点，指向要改的位置': 'Drag from start to end to point at a spot to change',
  方框: 'Box',
  框出一块区域: 'Draw a box around an area',
  圆圈: 'Circle',
  圈出按钮或文字: 'Circle a button or text',
  手绘线条: 'freehand line',
  彩色: 'colored',

  // 快捷入口弹窗
  'https://example.com，或从下方常用网站里选': 'https://example.com, or pick a common site below',
  先选一个分组: 'Choose a group first',
  先选一个小应用: 'Choose a mini app first',
  先选一个笔记本: 'Choose a notebook first',
  先选一个系统应用: 'Choose a system app first',
  先选一个视图: 'Choose a view first',
  先选一篇笔记: 'Choose a note first',
  '共 {n} 个': '{n} total',
  其他应用: 'Other apps',
  '原来选择的应用已不存在，请重新选一个。': 'The previously selected app no longer exists; please choose another.',
  '原来选择的应用找不到了，可能已卸载；请重新选一个。':
    'The previously selected app can no longer be found — it may have been uninstalled. Please choose another.',
  去应用市场: 'Open App Market',
  '只支持 http / https；点击时用系统默认浏览器打开。':
    "Only http / https is supported; links open in your system's default browser.",
  '只显示已安装的小应用，没有想要的可以：': "Only installed mini apps are shown. If you don't see what you need:",
  '只读取开始菜单里的快捷方式；绿色版软件可以点「手动选择」直接挑程序。':
    'Only Start menu shortcuts are read; for portable software, click "Choose manually" to pick the program directly.',
  '名称（可留空）': 'Name (optional)',
  '安装 Windows 桌面版后，就能把微信、浏览器、Office 等程序放进首页。':
    'Install the Windows desktop version to add programs like WeChat, browsers, and Office to Home.',
  已选择: 'Selected',
  '已选择「{name}」': 'Selected "{name}"',
  常用网站: 'Common sites',
  应用程序: 'Application',
  开始菜单快捷方式: 'Start menu shortcut',
  '快捷入口只保存指向，不会复制笔记或网页内容。':
    'Shortcuts only store a reference; they do not copy notes or web content.',
  手动选择: 'Choose manually',
  手动选择程序: 'Choose a program',
  '手动选择程序需要在桌面客户端里使用。': 'Manually choosing a program requires the desktop client.',
  '扫描不到？手动选择程序或开始菜单快捷方式': "Can't find it? Choose a program or Start menu shortcut manually",
  扫描中: 'Scanning',
  '扫描本机应用失败，请重试': 'Failed to scan local apps; please try again',
  '找不到想加的软件？点上方「手动选择」，直接选它的 exe、快捷方式或 .app。':
    'Can\'t find the software? Click "Choose manually" above to pick its exe, shortcut, or .app directly.',
  搜索小应用: 'Search mini apps',
  搜索应用名称: 'Search app names',
  搜索应用名称或说明: 'Search app names or descriptions',
  搜索标题或笔记本: 'Search titles or notebooks',
  搜索系统应用: 'Search system apps',
  新建入口: 'New shortcut',
  桌面客户端: 'desktop client',
  '正在打开选择框…': 'Opening picker…',
  '正在扫描电脑上的应用…': 'Scanning apps on this computer…',
  '没有匹配「{q}」的应用': 'No apps match "{q}"',
  没有找到可添加的应用: 'No apps available to add',
  没有找到笔记: 'No notes found',
  '没能打开文件选择框，请稍后再试。': 'Could not open the file picker; please try again later.',
  点一下自动填入: 'Click to fill in',
  '点一张卡片选中；名称、图标和颜色都跟随应用信息。':
    "Click a card to select it; the name, icon, and color follow the app's info.",
  '点击后打开今天的日记，没有就自动创建。': "Opens today's journal; creates it automatically if missing.",
  '第 {n} 版': 'version {n}',
  类型: 'Type',
  '系统应用需要桌面客户端：网页版读不到电脑上的程序。':
    'System apps require the desktop client: the web version cannot read programs on this computer.',
  编辑入口: 'Edit shortcut',
  '网址格式不正确，只支持 http / https': 'Invalid URL; only http / https is supported',
  '让 AI 做一个': 'Have AI build one',
  请选择: 'Select…',
  跟随目标名称: 'Follow target name',
  跟随网址: 'Follow URL',
  '还有 {n} 个，输入名称继续筛选。': '{n} more; type a name to narrow down.',
  还没有小应用: 'No mini apps yet',
  '这个文件不能作为应用入口，请换一个程序或快捷方式。':
    'This file cannot be used as an app entry; choose a different program or shortcut.',
  '这里只显示已经安装的小应用；可以让 AI 做一个，或去应用市场挑现成的。':
    'Only installed mini apps are listed. Have AI build one, or pick one from the App Market.',
  选择中: 'Choosing',
  选择小应用: 'Choose a mini app',
  选择笔记: 'Choose a note',
  选择笔记本: 'Choose a notebook',
  选择系统应用: 'Choose a system app',
  选择视图: 'Choose a view',
  重新扫描: 'Rescan',
  重新扫描电脑上的应用: 'Rescan apps on this computer',

  // 应用市场与导入
  'AI 生成': 'AI generated',
  'AI 生成 · 已经保存的小应用都在这里；点卡片打开，点 + 把删掉的入口加回首页':
    'AI generated · All saved mini apps live here. Click a card to open it, or click + to add a removed entry back to Home',
  'v{n} · 已保存到仓库': 'v{n} · Saved to repository',
  '{name} 预览': '{name} preview',
  '{name}已经在首页': '{name} is already on Home',
  '{name}已经在首页，不用重复添加': '{name} is already on Home — no need to add it again',
  '{n} 个文件': '{n} files',
  '「{name}」已加回首页': 'Added 「{name}」 back to Home',
  '「{name}」已添加到首页': 'Added 「{name}」 to Home',
  '「{name}」已经在首页了': '「{name}」 is already on Home',
  '「{name}」已经安装过了，不用重复添加': '「{name}」 is already installed — no need to add it again',
  '「{name}」应用还在，只是入口被删了；点 + 加回首页':
    '「{name}」 is still installed, only its entry was removed. Click + to add it back to Home',
  '一次一个 HTML 或 zip；导入后先载入预览，不会自动保存':
    'One HTML or zip at a time. Imports load a preview first and are not saved automatically',
  '一次一个文件；多个文件请先压成一个 zip': 'One file at a time; zip multiple files together first',
  '一次只能导入一个文件：一个 HTML，或一个 zip。': 'Only one file can be imported at a time: one HTML, or one zip.',
  '一次只能导入一个文件：选一个 HTML，或者一个 zip。':
    'Only one file can be imported at a time: choose one HTML file, or one zip.',
  不读取笔记与密钥: 'No access to notes or keys',
  '之后想改名字、说明或继续用 AI 修改，在首页应用卡片的「…」菜单里操作。':
    'To rename it, edit the description, or keep tweaking it with AI later, use the “…” menu on its Home card.',
  人工导入: 'Manual import',
  '人工导入 · 拖入一个 AI 生成的 HTML 或 zip，合并检查后再决定是否保存':
    'Manual import · Drop in an AI-generated HTML or zip, review the checks, then decide whether to save',
  会显示在首页入口的副标题里: 'Shown as the subtitle of the Home entry',
  '入口 {entry}': 'Entry {entry}',
  '入口没加上，请稍后再试': "Couldn't add the entry. Please try again later",
  关闭提示: 'Close notice',
  关闭提示后可以接着逛市场: 'Close this notice to keep browsing the market',
  关闭预览: 'Close preview',
  '内联 {n} 个资源': '{n} assets inlined',
  加回首页: 'Add back to Home',
  单页应用: 'Single-page app',
  '发给 AI 生成': 'Send to AI to generate',
  '只列出用 AI 生成并保存过的小应用；删掉应用后，这里就不会再显示。应用还在、只是首页入口被删时，点 + 就能加回来。':
    'Only AI-generated apps that have been saved are listed here. Deleted apps no longer appear. If an app still exists but its Home entry was deleted, click + to add it back.',
  '只要浏览器能直接打开就行；格式有问题时会逐条告诉你怎么改。':
    "It just needs to open directly in a browser. If there are format issues, we'll tell you how to fix each one.",
  可联网: 'Internet access allowed',
  '回到首页点「AI 小应用」做一个；保存后会自动出现在这里，也能随时把入口加回首页。':
    'Go to Home and click “AI mini app” to make one. It will appear here after saving, and you can add its entry back to Home anytime.',
  '在首页「快捷入口」里就能打开（通常放在「AI 小应用」分组）；桌面浮窗的「小应用」tab 里也能看到它。':
    'Open it from “Shortcuts” on Home (usually under the “AI mini apps” group). It also appears in the “Apps” tab of the desktop widget.',
  '复制下面的提示词，发给 Claude、WorkBuddy 或 ChatGPT，再把生成的文件拖回上面的框里。':
    'Copy the prompt below, send it to Claude, WorkBuddy, or ChatGPT, then drag the generated file back into the box above.',
  '复制失败，请手动选中提示词复制': 'Copy failed — please select and copy the prompt manually',
  复制提示词: 'Copy prompt',
  '复制提示词让 AI 重做': 'Copy prompt and have AI redo it',
  '大一点的 zip 需要几秒，请稍等': 'Larger zips take a few seconds — please wait',
  已合并并通过检查: 'Merged and passed checks',
  已安装: 'Installed',
  已添加: 'Added',
  '已经放进首页，想用的时候点一下就行': "It's on Home now — just click it when you want to use it",
  应用名称: 'App name',
  应用市场分类: 'App market categories',
  '应用还在本机，只是首页入口被删了；点「加回首页」重新放回快捷入口。':
    'The app is still on this device; only its Home entry was deleted. Click “Add back to Home” to restore the shortcut.',
  打开已安装: 'Open installed',
  打开试用: 'Open and try',
  '把 HTML 或 zip 拖到这里，或点击选择': 'Drag an HTML or zip here, or click to choose',
  '把「{name}」加回首页': 'Add 「{name}」 back to Home',
  把文件拖回来: 'Drag the file back',
  '挑现成的小应用装上；也可以切到「人工导入」，放自己的文件':
    'Install a ready-made mini app; or switch to “Manual import” to use your own file',
  提示词: 'Prompt',
  '提示词已复制，直接粘贴给 AI 就行': 'Prompt copied — just paste it to your AI',
  '暂不支持导入文件夹，请先把整个文件夹压成一个 zip 再拖进来。':
    "Folders can't be imported yet. Zip the whole folder first, then drag it in.",
  '有 {n} 处小问题，可以先预览看看': '{n} minor issues found — you can preview first',
  松手即可导入: 'Release to import',
  '正在准备预览…': 'Preparing preview…',
  '正在合并并检查…': 'Merging and checking…',
  '没有现成文件？让 AI 现在做一个': 'No file yet? Have AI make one now',
  添加到首页: 'Add to Home',
  '添加到首页：{name}': 'Add to Home: {name}',
  添加成功: 'Added successfully',
  '点卡片可以先在沙箱里预览；点右边的 + 直接添加到首页。添加后会告诉你在哪里打开，代码、名字、说明以后都能改。':
    "Click a card to preview it in the sandbox, or click + on the right to add it straight to Home. We'll show you where to open it, and you can change its code, name, and description later.",
  '点卡片直接打开；+ 只把入口加回首页': 'Click a card to open it; + only adds an entry back to Home',
  '点卡片预览，点 + 直接添加到首页': 'Click a card to preview, or + to add it straight to Home',
  '确认没问题后再保存，不会覆盖已有应用': "Save once you're happy — existing apps won't be overwritten",
  继续逛应用市场: 'Keep browsing the market',
  装不上: "Can't install",
  载入预览: 'Load preview',
  '还没有 AI 生成的小应用': 'No AI-generated mini apps yet',
  '这个应用已经在首页了，不用重复添加；可以直接打开使用。':
    'This app is already on Home — no need to add it again. You can open it directly.',
  '这个文件读不出来，换一个再试。': "Couldn't read this file. Try another one.",
  '这个模板暂时打不开预览。': "This template can't be previewed right now.",
  '这个模板装不上，稍后再试。': "Couldn't install this template. Try again later.",
  这份文件暂时不能导入: "This file can't be imported yet",
  重新选择: 'Choose again',
  '预览 {name}': 'Preview {name}',
  '预览里随手试试，合适再添加到首页；添加后数据才会保存。':
    'Try things out in the preview; add it to Home when it looks right. Data is only saved after that.',
  '首页还没有分组，先新建一个分组再添加': 'Home has no groups yet — create one first',
  '去掉 localStorage / Cookie，状态用 window.glimnote.data 保存。':
    'Remove localStorage / cookies and save state with window.glimnote.data.',
  '去掉 window.parent / top，应用只能在自己的页面里运行。':
    'Remove window.parent / top — apps can only run inside their own page.',
  '去掉 iframe / object / embed，把内容直接画在页面里。':
    'Remove iframe / object / embed and draw the content directly in the page.',
  '把 javascript: 链接改成普通按钮点击事件。': 'Change javascript: links to regular button click handlers.',
  '去掉 <base> 标签，用相对路径即可。': 'Remove the <base> tag and use relative paths instead.',
  '去掉 meta refresh，改成页面里的按钮切换。': 'Remove meta refresh and switch views with in-page buttons instead.',
  '补上 <!doctype html> 和 <html>，或让 AI 重新输出完整页面。':
    'Add <!doctype html> and <html>, or have AI output the complete page again.',
  '让 AI 精简代码，或压缩图片后再试。': 'Have AI simplify the code, or compress the images and try again.',

  // 编辑器斜杠命令与查找
  '/标题': '/Heading',
  '/待办': '/Task',
  '/列表': '/List',
  '/有序': '/Numbered',
  '/引用': '/Quote',
  '/代码': '/Code',
  '/表格': '/Table',
  '/分割线': '/Divider',
  '/日期': '/Date',
  '/时间': '/Time',
  '/模板：{name}': '/Template: {name}',
  二级标题: 'Heading 2',
  任务清单: 'Task list',
  引用段落: 'Blockquote',
  '代码块，可粘贴并格式化': 'Code block; paste and format',
  在弹窗里填内容: 'Fill in the dialog',
  水平分隔: 'Horizontal divider',
  插入模板: 'Insert template',
  '开始写点什么…  选中文字可以用上方按钮加粗': 'Start writing… Select text and use the toolbar above to bold it',
  '开始写点什么…  输入 / 打开命令，输入 [[ 引用另一篇笔记':
    'Start writing… Type / for commands, or [[ to link another note',
  查找: 'Find',
  上一个: 'Previous',
  '上一个  Shift+Enter': 'Previous  Shift+Enter',
  下一个: 'Next',
  '下一个  Enter': 'Next  Enter',
  关闭查找: 'Close find',
  '关闭查找  Esc': 'Close find  Esc',
  无结果: 'No results',
  在当前笔记中查找: 'Find in this note',
  查找内容: 'Search text',
  '打开表格弹窗：改内容、加行加列': 'Open table dialog: edit content, add rows and columns',
  图片宽度: 'Image width',
  '缩小 10%': 'Shrink 10%',
  缩小图片: 'Shrink image',
  '放大 10%': 'Enlarge 10%',
  放大图片: 'Enlarge image',
  '去掉宽度限制，按原图显示': 'Remove width limit and show at original size',
  预览图片: 'Preview image',
  原始: 'Original',
  按住左右拖动调整图片宽度: 'Drag left or right to resize the image',
  拖动调整图片宽度: 'Drag to resize image',
  斜杠命令: 'Slash commands',
  命令: 'Commands',
  引用笔记: 'Link a note',

  // 首页入口与分组
  '{label} · {words} 字': '{label} · {words} words',
  上移: 'Move up',
  上移分组: 'Move group up',
  下移: 'Move down',
  下移分组: 'Move group down',
  '下载 HTML': 'Download HTML',
  入口已更新: 'Shortcut updated',
  入口已添加: 'Shortcut added',
  分组已创建: 'Group created',
  分组已更新: 'Group updated',
  分组操作: 'Group actions',
  删除入口: 'Remove shortcut',
  '删除分组…': 'Delete group…',
  删除分组失败: 'Failed to delete group',
  删除失败: 'Delete failed',
  '删除应用「{name}」？': 'Delete app "{name}"?',
  '删除这个应用…': 'Delete this app…',
  去市场: 'Go to market',
  导出应用失败: 'Failed to export app',
  '已下载「{name}.html」': 'Downloaded "{name}.html"',
  '已删除「{name}」': 'Deleted "{name}"',
  '已删除「{name}」入口，应用还在，可从应用市场加回来':
    'Removed the "{name}" shortcut. The app is still in the market and can be added back.',
  '应用代码和它的历史版本都会从这台设备删除，并随同步从其他设备删除。入口会一起移除。':
    'The app code and all its versions will be deleted from this device and synced away from other devices. The shortcut will be removed too.',
  '应用代码读不到了，可能已被删除或同步覆盖':
    'The app code could not be read; it may have been deleted or overwritten by sync',
  往这个分组里加一个入口: 'Add a shortcut to this group',
  '查看应用数据…': 'View app data…',
  没有其他分组: 'No other groups',
  添加一个入口: 'Add a shortcut',
  '用 AI 继续修改': 'Continue editing with AI',
  '移到「{name}」': 'Move to "{name}"',
  '移到其他分组…': 'Move to another group…',
  移动失败: 'Move failed',
  编辑应用信息: 'Edit app info',
  '这个 AI 应用已经删除了，可以编辑入口重新选择':
    'This AI app has been deleted; edit the shortcut to choose another one.',

  // 设置页
  ' · 改动过大可能影响生成效果，可随时恢复默认':
    ' · Large changes may affect generation quality; you can restore the default anytime',
  ' 网页版受浏览器跨域限制，连接失败时请改用桌面版。':
    ' The web version is limited by browser CORS; if connection fails, use the desktop app.',
  '1 分钟': '1 min',
  '5 分钟': '5 min',
  '15 分钟': '15 min',
  '60 分钟': '60 min',
  'AI 设置分类': 'AI settings tabs',
  'AI 设置已保存': 'AI settings saved',
  'Electron 桌面端': 'Electron desktop',
  'Git 历史': 'Git history',
  'GitCode 免费仓库容量以平台为准，单文件约 100 MB':
    'GitCode free repo limits follow the platform; max file size about 100 MB',
  'GitHub 建议仓库控制在 1 GB 以内，单文件 100 MB':
    'GitHub recommends keeping the repo under 1 GB; max file size 100 MB',
  'Gitee 免费仓库 500 MB，单文件 50 MB': 'Gitee free repo: 500 MB total, 50 MB per file',
  'OpenAI 兼容地址，通常以': 'OpenAI-compatible endpoint, usually ending with',
  '{msg} 再点一次底部的「校验并连接」即可继续。': '{msg} Tap "Verify & connect" at the bottom again to continue.',
  '{n} 分钟': '{n} min',
  '{n} 秒后自动重启安装；需要先保存并同步笔记。': 'Restarting to install in {n}s; save and sync your notes first.',
  '{reason} 也可以到平台网页自己改：{hint}': '{reason} You can also change it on the platform website: {hint}',
  '{who}/{repo} 现在任何人都能看到里面的笔记。点「改为私有并连接」会先把仓库改成私有，再继续同步；取消则不会连接。':
    'Anyone can currently see the notes in {who}/{repo}. "Make private & connect" makes the repo private first, then continues syncing; Cancel will not connect.',
  '→ Generate new token (classic)，勾选': '→ Generate new token (classic), check',
  '。网页版可能被浏览器的跨域策略拦住，连不上时请改用桌面客户端。':
    '. The web version may be blocked by CORS; if it cannot connect, use the desktop app.',
  '「{combo}」已经被「{label}」使用，这次修改没有保存。':
    '"{combo}" is already used by "{label}"; this change was not saved.',
  一般不用改: 'Usually unchanged',
  上次同步: 'Last sync',
  下载更新: 'Download update',
  '下载更新失败，请稍后再试': 'Failed to download the update. Please try again later',
  '下载更新失败：{err}': 'Failed to download the update: {err}',
  '丢掉本机的 Git 缓存，按远端最新历史重建，并用它覆盖工作区。本机还没推送的改动会丢失，开始前会自动导出 ZIP 备份。':
    'Discard the local Git cache, rebuild from the latest remote history, and overwrite the workspace with it. Unpushed local changes will be lost; a ZIP backup is exported automatically before starting.',
  之后只有比这个版本更新的版本才会提醒: 'Only newer versions will be shown later',
  云端: 'Cloud',
  仅桌面端支持多个工作区: 'Multiple workspaces are only supported in the desktop app',
  '仓库 {name} · {who}/{repo} 已经由工作区「{ws}」使用。直接切换过去即可继续用那一份笔记，不会在同一台电脑上维护两份同步副本。':
    'Repo {name} · {who}/{repo} is already used by workspace "{ws}". Switch to it to keep using those notes instead of maintaining two synced copies on this computer.',
  '仓库 {who}/{repo} 已创建。它需要单独的工作区，确认后应用会切换过去并自动连接。':
    'Repo {who}/{repo} has been created. It needs its own workspace; after you confirm, the app will switch to it and connect automatically.',
  '仓库 {who}/{repo} 已经存在，但现在是公开的。先确认是否改为私有。':
    'Repo {who}/{repo} already exists but is public. Confirm whether to make it private.',
  '仓库 {who}/{repo} 目前是公开的，先确认是否改为私有。':
    'Repo {who}/{repo} is currently public. Confirm whether to make it private.',
  '仓库 {who}/{repo} 还关联着工作区「{name}」，两边会各自同步同一份笔记':
    'Repo {who}/{repo} is still linked to workspace "{name}"; both will sync the same notes separately',
  仓库体积: 'Repo size',
  仓库名称: 'Repo name',
  '仓库已创建，正在连接…': 'Repo created. Connecting…',
  '仓库已经存在，正在直接连接…': 'Repo already exists. Connecting directly…',
  '仓库已经建好了，不用再创建。但网页版浏览器不能直接连接 Git 服务器（跨域限制），所以这次没法同步。请改用桌面客户端登录这个仓库；本地笔记不受影响。':
    'The repo is ready, no need to create it again. But the web version cannot connect directly to a Git server (CORS), so syncing is unavailable here. Sign in to this repo in the desktop app; local notes are unaffected.',
  仓库维护: 'Repo maintenance',
  代码托管平台: 'Git hosting platform',
  '令牌校验通过，正在连接 {who}/{repo}…': 'Token verified. Connecting to {who}/{repo}…',
  '任何界面按 Alt + Space（被占用时为 Ctrl + Alt + Space）打开小窗，Ctrl + Enter 存入灵感，稍后再整理。':
    'Press Alt + Space anywhere (Ctrl + Alt + Space if taken) to open a small window; Ctrl + Enter saves to Ideas for later.',
  '会把当前内容压成新的起点并强制推送到远端，旧提交（包括图片、附件的旧版本）将从仓库删除，体积通常能明显下降。其他设备之后需要重新下载。开始前会自动导出一份 ZIP 备份。':
    'Squashes the current content into a new starting point and force-pushes it, removing old commits (including old image/attachment versions) from the repo. Size usually drops significantly. Other devices will need to re-download. A ZIP backup is exported automatically before starting.',
  '会立即提交并推送，不受自动提交间隔限制。平时不需要点，改动会自动在后台同步。':
    'Commits and pushes immediately, ignoring the auto-commit interval. You normally do not need this; changes sync in the background.',
  会话内已保存: 'Saved for this session',
  '会重新下载远端历史，并用它覆盖本地工作区；本机还没推送的改动会丢失。开始前会自动导出一份 ZIP 备份。':
    'Re-downloads the remote history and overwrites the local workspace with it. Unpushed local changes will be lost. A ZIP backup is exported automatically before starting.',
  '保存后，站内生成和导入弹窗会使用新的提示词。':
    'After saving, in-app generation and the import dialog will use the new prompts.',
  保存提示词: 'Save prompts',
  '保持 main 即可，校验后也会自动识别仓库的默认分支；只有你的仓库用 master 之类的名字时才需要改。':
    'Keep main. Verification also detects the repo default branch; change it only if your repo uses a name like master.',
  '保持 my-notes 就行。点底部的校验按钮时如果这个仓库还不存在，会弹窗问你要不要创建，确认后自动建好，免费。':
    'Keep my-notes. If the repo does not exist when you verify, a dialog asks whether to create it; confirm and it is created for free.',
  '候选模型：{list}': 'Suggested models: {list}',
  先填写接口地址和模型名: 'Fill in the endpoint URL and model name first',
  先备份并压缩: 'Back up & compact',
  先备份并重新下载: 'Back up & re-download',
  '共 {n} 个文件': '{n} files',
  关: 'Off',
  关闭到托盘: 'Close to tray',
  关闭开机自动启动: 'Disable launch at login',
  关闭弹层: 'Close overlay',
  '关闭按钮只是收起窗口，笔记继续在后台同步；从托盘菜单可以真正退出。':
    'The close button only hides the window; notes keep syncing in the background. Quit from the tray menu.',
  关闭时收起到托盘: 'Hide to tray on close',
  关闭时退出应用: 'Quit on close',
  关闭窗口时最小化到托盘: 'Minimize to tray when closing',
  '写作三条影响润色、续写和待办总结；AI 小应用两条用于站内生成和「应用市场 → 人工导入」的复制说明。点标题展开，改完保存。':
    'Three writing prompts affect polish, continuation, and task summaries; two AI mini-app prompts are used for in-app generation and the "Market → Manual import" copy instructions. Tap a title to expand, then save.',
  准备独立工作区失败: 'Failed to prepare a separate workspace',
  分支: 'Branch',
  分钟: 'Minute',
  '切换后立即生效，界面文字会随之更新。': 'Applies immediately; the interface language updates at once.',
  '切换工作区后会跟着换成对应工作区的文件夹。': "Switching workspaces will use that workspace's folder.",
  '切换工作区后，同步、令牌和日志都会跟着切换。': 'Switching workspaces also switches sync, token, and logs.',
  切换过去: 'Switch to it',
  '删除的笔记保留 30 天，可随时恢复。': 'Deleted notes are kept for 30 days and can be restored anytime.',
  到点提醒已关闭: 'Reminders off',
  到点提醒已开启: 'Reminders on',
  '加粗、任务清单、查找等编辑区快捷键保持不变。':
    'Editing shortcuts such as bold, task list, and find remain unchanged.',
  '历史已压缩 · {from} → {to}': 'History compacted · {from} → {to}',
  '压缩仓库历史？': 'Compact repo history?',
  压缩历史: 'Compact history',
  '压缩失败：{err}': 'Compaction failed: {err}',
  '发现新版本 {v}。可以下载更新，也可以先忽略这个版本。':
    'Version {v} is available. You can download it or ignore this version for now.',
  '取消，不连接': 'Cancel, do not connect',
  '另一台设备把仓库历史压成了新的起点。为了不把旧的大文件重新推回去，同步已暂停。请先导出备份，再按远端重建本地仓库。':
    'Another device compacted the repo history into a new starting point. Syncing is paused to avoid pushing old large files back. Export a backup first, then rebuild the local repo from the remote.',
  '只解除绑定，本地笔记不会删除；授权信息会一并清除。':
    'Only unbinds the repo; local notes are kept. Authorization info is cleared.',
  只需填一次: 'Only once',
  合计: 'Total',
  同步怎么做: 'How syncing works',
  同步状态: 'Sync status',
  '同步状态：': 'Sync status: ',
  启动: 'Startup',
  启动时打开上次的笔记: 'Open the last note on startup',
  启动时显示首页: 'Show Home on startup',
  '国内的代码托管平台，手机号就能注册，私有仓库免费。':
    'A Chinese Git hosting platform; sign up with a phone number, private repos are free.',
  '在 {host} 查看仓库': 'View repo on {host}',
  '在浏览器中打开 {host}': 'Open {host} in the browser',
  '在浏览器中打开 {name} 令牌页面': 'Open the {name} token page in the browser',
  '地址、模型和密钥只保存在这台设备': 'URL, model, and key are stored only on this device',
  存储: 'Storage',
  '安全边界：数据只写入你自己的私有仓库；公开仓库会先提示改为私有，不确认就不连接。令牌只存在这台设备，权限越小越好。':
    'Security: data is written only to your own private repo; public repos prompt to be made private and are not connected without confirmation. The token stays on this device; use the least privilege possible.',
  '安装版会从 GitCode Releases 检查新版本；下载完成后可以重启安装，网页版刷新页面即是最新。':
    'The installed app checks GitCode Releases for new versions; after downloading you can restart to install. In the web version, refreshing loads the latest.',
  定时检查: 'Check interval',
  定时检查更新: 'Check for updates on a timer',
  '密钥只保存在这台设备的浏览器本地存储里，不会同步到仓库，也不会写进笔记。':
    "The key is stored only in this device's local storage. It is not synced to the repo or written into notes.",
  '导入 Markdown': 'Import Markdown',
  '导入到 {name} 笔记本。': 'Import into the {name} notebook.',
  '导出 ZIP': 'Export ZIP',
  导出全部笔记: 'Export all notes',
  导出日志: 'Export logs',
  '导出运行环境、同步状态与最近 300 条同步 / 连接日志。Token、仓库地址等敏感信息会自动打码，不含笔记正文。':
    'Exports the runtime environment, sync status, and the latest 300 sync/connection log entries. Sensitive data such as tokens and repo addresses is redacted; note body text is not included.',
  '将把当前工作区的笔记整体复制到 {path}，校验完整后删除旧文件夹；其它工作区的笔记不受影响。迁移期间请别关闭应用，完成后会自动重新载入。':
    'Copies all notes in the current workspace to {path}, verifies them, then deletes the old folder. Other workspaces are unaffected. Do not close the app during migration; it reloads automatically when done.',
  '展开一项即可修改，留空回落默认': 'Expand an item to edit; leave blank to use the default',
  已关闭开机自动启动: 'Launch at login disabled',
  '已切换到独立工作区「{name}」，应用重启后会自动连接':
    'Switched to separate workspace "{name}"; it will connect automatically after restart',
  '已取消：公开仓库不会被连接。也可以现在去平台把它改为私有，改完回来再点一次底部的校验按钮即可。':
    'Cancelled: the public repo will not be connected. You can make it private on the platform now, then come back and tap Verify again.',
  '已导入 {n} 篇笔记': 'Imported {n} notes',
  '已导出 ZIP 备份，开始压缩历史': 'ZIP backup exported; compacting history',
  '已导出 ZIP 备份，正在用仓库覆盖本地': 'ZIP backup exported; overwriting local with the repo',
  '已导出 ZIP 备份，正在重新下载远端': 'ZIP backup exported; re-downloading from remote',
  已导出全部笔记: 'All notes exported',
  已开启开机自动启动: 'Launch at login enabled',
  '已忽略版本 {v}，之后有更新的版本才会再提醒': 'Version {v} ignored; you will be reminded only for newer versions',
  '已打开笔记目录；改好文件名后再点「校验并连接」':
    'Notes folder opened; rename the file, then tap "Verify & connect" again',
  '已找到私有仓库 {who}/{repo}。网页版不能直连 Git 服务器，请用桌面客户端完成连接。':
    'Found private repo {who}/{repo}. The web version cannot connect directly to Git servers; use the desktop app to connect.',
  '已按 {min}–{max}MB 调整': 'Adjusted to {min}–{max} MB',
  已按远端最新历史重建本地仓库: 'Local repo rebuilt from the latest remote history',
  已改为私有仓库: 'Repo is now private',
  '已改为私有，正在连接…': 'Made private. Connecting…',
  已断开云端连接: 'Disconnected from the cloud repo',
  '已有 GitHub 账号就用它；国内网络访问 GitHub 可能需要代理。':
    'Use it if you already have a GitHub account; GitHub may require a proxy in some regions.',
  已自定义: 'Custom',
  已连接: 'Connected',
  '已连接。合并时发现同名笔记，保留了 {n} 份冲突副本，两份内容都在。':
    'Connected. {n} note(s) had the same name during merge; conflict copies were kept so both versions are preserved.',
  已连接云端仓库: 'Connected to the cloud repo',
  '已连接，之后的修改会自动同步。': 'Connected. Future changes will sync automatically.',
  '已连接，保留了 {n} 份冲突副本': 'Connected; kept {n} conflict copies',
  '常驻桌面的小卡片，直接看今天的待办、勾完成、随手记灵感。':
    "A small always-on-desktop card for today's tasks, checking them off, and jotting ideas.",
  平台: 'Platform',
  '平台还没有生效，请等几秒再试一次；也可以到平台手动确认仓库已是私有。':
    'The platform has not applied the change yet. Wait a few seconds and try again, or confirm on the platform that the repo is private.',
  应用版本: 'App version',
  开: 'On',
  开启开机自动启动: 'Enable launch at login',
  开始迁移: 'Start migration',
  开机自动启动: 'Launch at login',
  '强制覆盖本地失败：{err}': 'Failed to overwrite local: {err}',
  '当前工作区「{name}」的笔记文件夹，所有笔记都是普通 Markdown 文件，换电脑或做备份直接拷这个文件夹就行。':
    'The notes folder for the current workspace "{name}". All notes are plain Markdown files; just copy this folder to move computers or make a backup.',
  '当前工作区「{ws}」对应的是另一份笔记。只有同一平台、同一账号、同一仓库才算同一份日志；这次会为 {name} 的 {who}/{repo} 新建一个独立工作区和独立目录，写好同步配置与令牌后切换过去，应用重启会自动连接。当前工作区的笔记不会改动。':
    'The current workspace "{ws}" belongs to different notes. Only the same platform, account, and repo count as the same notebook; the app will create a separate workspace and folder for {name}\'s {who}/{repo}, write sync settings and the token, then switch to it. It will connect automatically after restart. Notes in the current workspace are untouched.',
  '当前工作区还没有关联云端仓库。': 'This workspace is not linked to a cloud repo yet.',
  '当前是自定义位置；点「恢复默认」会迁回这个工作区创建时的文件夹':
    'This is a custom location; "Restore default" moves notes back to the folder created with this workspace',
  '当前版本不支持自动创建独立工作区。请到「设置 → 常规 → 管理工作区」新建一个工作区，再连接到这个仓库。':
    'This version cannot create a separate workspace automatically. Go to Settings → General → Manage workspaces, create one, then connect it to this repo.',
  当前环境不支持: 'Unsupported in this environment',
  待办浮窗: 'Task card',
  '待办设了具体时间才会提醒：到点在桌面右下角弹出独立小窗并响两声提示音，主窗口收起也能看到；应用上锁时只提示条数，不露出待办标题。':
    'Reminders fire only for tasks with a specific time: a small window pops up at the bottom-right and plays two beeps, even if the main window is hidden. When the app is locked, only the count is shown, never task titles.',
  快捷键已恢复默认: 'Shortcuts restored to defaults',
  '快捷键已改为 {combo}': 'Shortcut changed to {combo}',
  '忽略失败：{err}': 'Failed to ignore: {err}',
  恢复全部默认: 'Restore all defaults',
  恢复默认: 'Restore default',
  手动同步: 'Sync now manually',
  '手机号就能注册，私有仓库免费，国内直连不用代理。':
    'Sign up with a phone number; private repos are free and direct access needs no proxy.',
  '打不开日志文件夹：{err}': 'Cannot open the log folder: {err}',
  '打不开目录：{err}': 'Cannot open the folder: {err}',
  '打包为 ZIP，包含所有 Markdown 与图片附件，可直接用其他编辑器打开。':
    'Packs everything into a ZIP with all Markdown files and image attachments; open it in any other editor.',
  '打开 {host}': 'Open {host}',
  打开仓库设置页手动改为私有: 'Open repo settings to make it private',
  打开仓库设置页改为私有: 'Open repo settings to change to private',
  打开令牌页面: 'Open token page',
  打开发布页: 'Open releases page',
  打开回收站: 'Open Trash',
  '打开应用先看到快捷入口和今天的概况。关掉后回到上次打开的笔记。':
    "Open the app to shortcut entries and today's overview. Turn off to return to the last opened note.",
  打开文件夹: 'Open folder',
  '打开文件夹选择器失败：{err}': 'Failed to open the folder picker: {err}',
  技术细节已复制: 'Technical details copied',
  '把当前内容做成一个全新的提交起点并强制推送，清掉旧提交里的图片和附件历史，之后体积约等于当前笔记加附件。其他设备需要重新下载；开始前会自动导出 ZIP 备份。':
    'Turns the current content into a brand-new starting commit and force-pushes it, clearing image and attachment history from old commits. Size afterwards is roughly the current notes plus attachments. Other devices must re-download; a ZIP backup is exported automatically first.',
  把当前工作区的笔记迁回创建时的文件夹: "Move this workspace's notes back to its original folder",
  '按 Ctrl + Alt + D 随时开关。': 'Press Ctrl + Alt + D to toggle anytime.',
  '按 Esc 取消': 'Press Esc to cancel',
  '按下新组合…': 'Press new combo…',
  按服务商文档填写: 'See the provider docs',
  授权令牌: 'Access token',
  '授权令牌只保存在这台设备上：网页版关闭页面后需要重新填写，桌面版会用系统加密保存。笔记只会同步到私有仓库；如果仓库是公开的，连接前会先问你要不要改为私有，不确认就不会连。':
    'The access token is stored only on this device: in the web version you must re-enter it after closing the page, while the desktop app stores it with system encryption. Notes sync only to private repos; if a repo is public, you are asked whether to make it private first, and it will not connect without confirmation.',
  '授权令牌已清空，请重新填写后再校验。': 'The access token is empty. Fill it in again and verify.',
  接口地址: 'API endpoint',
  推荐: 'Recommended',
  提示词已保存: 'Prompts saved',
  '插入图片或附件时的单文件上限，超过会提示跳过。默认 {def}MB，可设 {min}–{max}MB。实际还会受平台限制：Gitee 免费仓库单文件 50MB，GitHub / GitCode 约 100MB。插入大图会自动压到长边 2000px，通常能省下一大半体积。':
    'Per-file size limit when inserting images or attachments; larger files are skipped with a notice. Default {def} MB, configurable from {min} to {max} MB. Platform limits still apply: Gitee free repos allow 50 MB per file, GitHub / GitCode about 100 MB. Large images are automatically resized to 2000 px on the long edge, usually saving more than half the size.',
  '改为私有失败。': 'Failed to make it private.',
  改为私有并连接: 'Make private & connect',
  数据在哪: 'Where data lives',
  断开: 'Disconnect',
  '断开云端连接？': 'Disconnect from the cloud repo?',
  断开连接: 'Disconnect',
  新建独立工作区并切换: 'Create separate workspace & switch',
  '新版本 {v} 已下载': 'Version {v} downloaded',
  新版本已下载: 'New version downloaded',
  无: 'None',
  日志文件: 'Log files',
  显示: 'Show',
  显示令牌: 'Show token',
  '显示令牌，核对有没有粘贴完整': 'Show token to check it was pasted completely',
  显示密钥: 'Show key',
  显示待办浮窗: 'Show task card',
  '暂时读不到体积，点右上角重试': 'Size unavailable right now; tap refresh at top right to retry',
  '更改位置…': 'Change location…',
  '更新失败：{msg}': 'Update failed: {msg}',
  '更新已下载，重启后会静默安装，笔记会先自动保存并同步。':
    'The update is downloaded. It will install silently after restart; notes are saved and synced first.',
  '最大输出 tokens': 'Max output tokens',
  '最大输出 tokens 说明': 'About max output tokens',
  服务商: 'Provider',
  未知错误: 'Unknown error',
  未连接: 'Not connected',
  '本地优先 · Markdown · Git 同步 · Windows 与网页': 'Local-first · Markdown · Git sync · Windows & web',
  本地模型可不填: 'Optional for local models',
  '本地笔记会保留；重新连接后可继续同步。': 'Local notes are kept; sync resumes after reconnecting.',
  '本机改动随时写盘，但隔一段时间才合并成一次 Git 提交。间隔越长，仓库增长越慢；即使不提交，每篇笔记的本地历史也照常保留，随时能回滚。':
    'Local changes are written to disk right away but merged into a Git commit only at intervals. Longer intervals keep the repo growing more slowly; even without committing, each note keeps its local history and can be rolled back anytime.',
  和: 'and',
  '权限，生成后复制到这里。repo 用于同步笔记，workflow 用于云端推送；暂时不用云端推送的话可以只勾 repo。不要选 Fine-grained tokens。':
    'permissions, then copy it here. repo is for note sync and workflow is for cloud push; if you do not need cloud push yet, repo alone is enough. Do not use Fine-grained tokens.',
  校验令牌: 'Verify token',
  校验失败: 'Verification failed',
  校验并连接: 'Verify & connect',
  桌面: 'Desktop',
  '桌面版把启动、同步、连接和界面报错按天写进本机文件，最多留 7 天。遇到问题时点「打开文件夹」，把当天那份 .log 发过来就行。':
    'The desktop app writes startup, sync, connection, and UI errors to local files by day, kept for 7 days. If you hit a problem, tap "Open folder" and send the .log file for that day.',
  检查更新: 'Check for updates',
  预发版本: 'Prerelease',
  模型: 'Model',
  模型已响应: 'Model responded',
  '正在下载…': 'Downloading…',
  '正在保留本机内容，并把仓库版本存为冲突副本': 'Keeping local content and saving the repo version as conflict copies',
  '正在准备独立工作区…': 'Preparing a separate workspace…',
  '正在切换工作区，稍等片刻…': 'Switching workspace, one moment…',
  '正在创建私有仓库…': 'Creating private repo…',
  '正在压缩…': 'Compacting…',
  '正在压缩历史…': 'Compacting history…',
  '正在备份本机笔记，然后用仓库内容覆盖': 'Backing up local notes, then overwriting with the repo',
  '正在把仓库改为私有…': 'Making the repo private…',
  '正在把缺失的笔记补回本地，不会删除云端内容': 'Restoring missing notes locally; nothing is deleted from the cloud',
  '正在改为私有…': 'Making private…',
  '正在校验令牌…': 'Verifying token…',
  '正在测试连接…': 'Testing connection…',
  '正在统计…': 'Calculating…',
  正在读取系统启动项: 'Reading the startup item',
  '正在迁移笔记…': 'Migrating notes…',
  '正在连接仓库并合并…': 'Connecting to the repo and merging…',
  '正在重新下载…': 'Re-downloading…',
  正文宽度: 'Text width',
  '每个工作区都有独立的笔记文件夹、云端仓库、令牌、日志和界面设置。同一台电脑多人使用，或想把工作和私人笔记完全分开时，各建一个工作区即可，互不覆盖。':
    'Each workspace has its own notes folder, cloud repo, token, logs, and UI settings. When several people share a computer, or you want work and personal notes fully separate, create one workspace each; they never overwrite each other.',
  '没有创建仓库。想换名字的话，改好仓库名称后再点一次底部的校验按钮即可。':
    'No repo was created. To change the name, edit the repo name and tap Verify at the bottom again.',
  没有可导入的文件: 'No importable files',
  '没能创建独立工作区：{err}。当前工作区的笔记没有改动。':
    'Could not create a separate workspace: {err}. Notes in the current workspace are untouched.',
  没能打开浏览器: 'Could not open the browser',
  '没能记住这个版本，请稍后再试': 'Could not remember this version. Please try again later',
  测试连接: 'Test connection',
  '浏览器 / PWA': 'Browser / PWA',
  '浏览器 OPFS（LightningFS）': 'Browser OPFS (LightningFS)',
  '浏览器不允许网页直接访问 Git 服务器（跨域限制），所以同步这一步要回到桌面客户端完成。你仍然可以在这里校验令牌、把私有仓库准备好，之后在桌面端登录同一个仓库即可；笔记不会丢失。':
    'Browsers do not allow web pages to access Git servers directly (CORS), so syncing must be done in the desktop app. You can still verify the token and prepare the private repo here, then sign in to the same repo in the desktop app; nothing will be lost.',
  点击后按下新组合: 'Click, then press a new combo',
  点击复制这句技术细节: 'Click to copy these technical details',
  '点右侧组合键后按下新的按键即可。按 Esc 取消，按 Backspace 恢复这一项；组合冲突时不会保存。':
    'Click the combo on the right, then press the new keys. Esc cancels; Backspace resets this item. Conflicting combos are not saved.',
  '独立工作区「{name}」已经建好，但切换时出错：{err}。请到「设置 → 常规 → 管理工作区」手动切换后再连接。':
    'Separate workspace "{name}" was created, but switching failed: {err}. Go to Settings → General → Manage workspaces, switch manually, then connect.',
  现在还不能安装更新: 'The update cannot be installed right now',
  '生成 AI 小应用时允许模型输出的上限，思考型模型的「思考过程」也算在里面。默认 {def}；经常提示「输出到上限、代码没写完」就调大，反复超时或额度消耗太快就调小（{min}–{max}）。润色、续写和连接测试不受这里影响。':
    'The maximum output allowed when generating an AI mini-app; reasoning models\' "thinking" also counts. Default {def}. Increase it if you often see "hit the output limit, code incomplete"; decrease it if requests time out or quota burns too fast ({min}–{max}). Polish, continuation, and connection tests are not affected.',
  '用仓库覆盖本地失败：{err}': 'Failed to overwrite local with the repo: {err}',
  '登录系统后自动打开萤光笔记主窗口，不用再去开始菜单找。':
    'Opens the Glimnote main window automatically after you sign in, so you do not need the Start menu.',
  真实文件系统: 'Real file system',
  立即同步: 'Sync now',
  '笔记以纯文本 Markdown 保存在本机（网页版使用浏览器 OPFS），一个笔记一个文件，文件夹就是笔记本。':
    'Notes are saved locally as plain Markdown (the web version uses browser OPFS). One note is one file; folders are notebooks.',
  笔记存储位置: 'Notes storage location',
  '笔记已迁移（{n} 个文件），马上重新载入…': 'Notes moved ({n} files); reloading now…',
  笔记数: 'Notes',
  笔记本数: 'Notebooks',
  '笔记现在还只存在这台电脑上。': 'Your notes currently exist only on this computer.',
  '管理工作区…': 'Manage workspaces…',
  '粘贴 API Key': 'Paste API key',
  '粘贴 GitCode 访问令牌': 'Paste GitCode access token',
  '粘贴 GitHub 令牌（ghp_ 开头）': 'Paste GitHub token (starts with ghp_)',
  '粘贴 Gitee 私人令牌': 'Paste Gitee personal token',
  '结尾；本机 Ollama 填 http://127.0.0.1:11434/v1。': 'and for local Ollama use http://127.0.0.1:11434/v1.',
  '统计中…': 'Calculating…',
  '编辑与阅读预览共用的行宽；屏幕宽时选「宽」可以让文字铺得更开。':
    'Line width shared by editing and preview; choose "Wide" on large screens to spread text out.',
  '编辑器工具栏里点 ✨ 可以润色选中的文字，或顺着光标前的内容续写。只有你点按钮时才会把这段文字发给下面的服务商，AI 结果不会自动写进笔记。':
    'Tap ✨ in the editor toolbar to polish selected text or continue from the text before the cursor. Text is sent to the provider below only when you tap the button, and AI results are never written into notes automatically.',
  '网络不通，没能连上仓库。检查网络后再点一次。':
    'No network connection; could not reach the repo. Check your network and try again.',
  '网络中断，暂时没确认仓库是否建好。保持仓库名不变再点一次即可，不会重复创建。':
    'Network interrupted; could not confirm whether the repo was created. Keep the same repo name and tap again; it will not be created twice.',
  '网络中断，这次没连上。仓库已经建好了，不用再创建。':
    'Network interrupted; the connection failed. The repo is ready, no need to create it again.',
  '网页版只能本地写作。': 'The web version can only write locally.',
  '网页版只能校验令牌，连接同步需要桌面客户端':
    'The web version can only verify tokens; syncing requires the desktop app',
  '网页版无法打开本地目录，请手动找到笔记文件改名后再连接':
    'The web version cannot open local folders; find and rename the note file manually, then connect',
  '网页版没有本地文件，遇到问题请点「导出日志」把运行日志下载下来。':
    'The web version has no local files; if you hit a problem, tap "Export logs" to download the runtime log.',
  自动提交: 'Auto commit',
  自定义: 'Custom',
  '自定义同步间隔（分钟）': 'Custom sync interval (minutes)',
  自定义快捷键: 'Custom shortcuts',
  '自定义自动提交间隔（分钟）': 'Custom auto-commit interval (minutes)',
  '获取 API Key': 'Get an API key',
  '获取方式：右上角头像 → Settings → Developer settings → Personal access tokens →':
    'To get one: avatar at top right → Settings → Developer settings → Personal access tokens →',
  '获取方式：右上角头像 → 设置 → 安全设置 → 私人令牌 → 生成新令牌，勾选':
    'To get one: avatar at top right → Settings → Security → Personal tokens → Generate new token, check',
  '获取方式：右上角头像 → 设置 → 访问令牌 → 新建访问令牌，勾选仓库读写权限，生成后复制到这里；令牌只显示一次，记得先保存。':
    'To get one: avatar at top right → Settings → Access tokens → New access token, check repo read/write permission, then copy it here. The token is shown only once, so save it first.',
  '萤光笔记 Glimnote {version}': 'Glimnote {version}',
  '萤光笔记-诊断-{date}-{time}.txt': 'Glimnote-diagnostics-{date}-{time}.txt',
  '设置开机启动失败：{err}': 'Failed to set launch at login: {err}',
  诊断日志: 'Diagnostics',
  诊断日志已导出: 'Diagnostics exported',
  请先填写授权令牌: 'Fill in the access token first',
  请先填写授权令牌和仓库名称: 'Fill in the access token and repo name first',
  请填写仓库名称: 'Fill in the repo name',
  '请稍候…': 'One moment…',
  请稍后再试: 'Please try again later',
  读取开机启动项失败: 'Failed to read the startup item',
  '调低后浮窗平时半透明，鼠标移上去自动恢复不透明，不挡后面的内容。拉到 0% 完全隐形，把鼠标移回原位置或按 Ctrl+Alt+D 就能叫回来。':
    'Lower values keep the card translucent until you hover over it, so it does not block content behind. At 0% it is fully invisible; move the mouse back to the same spot or press Ctrl+Alt+D to bring it back.',
  '账号 {who} 的令牌校验通过，可以创建仓库了。': 'Token for {who} verified; you can create the repo now.',
  '迁移失败：{err}': 'Migration failed: {err}',
  '迁移笔记到新位置？': 'Move notes to a new location?',
  运行环境: 'Runtime',
  这个仓库已经有工作区: 'This repo already has a workspace',
  这个仓库是公开的: 'This repo is public',
  这个仓库需要单独的工作区: 'This repo needs its own workspace',
  这就是当前使用的文件夹: 'This is the current folder',
  '远端历史被压缩过，本机需要重新下载。': 'The remote history was compacted; this device must re-download.',
  '连上 GitCode 或 Gitee 的免费私有仓库，换电脑、重装系统都能接着写；笔记直接写进你的账号，不经过我们的服务器。':
    'Connect a free private repo on GitCode or Gitee and keep writing after switching computers or reinstalling. Notes go straight into your account, never through our servers.',
  连接到你的私有仓库: 'Connect to your private repo',
  连接失败: 'Connection failed',
  '连接成功：{reply}': 'Connected: {reply}',
  连接配置: 'Connection',
  选择文件: 'Choose files',
  '通过 isomorphic-git 直接读写 GitCode / Gitee / GitHub，无需自建服务器；冲突会保留冲突副本，绝不静默覆盖。':
    'Reads and writes GitCode / Gitee / GitHub directly via isomorphic-git—no self-hosted server needed. Conflicts are kept as conflict copies and never silently overwritten.',
  重启并安装: 'Restart & install',
  重新下载: 'Re-download',
  '重新下载失败：{err}': 'Re-download failed: {err}',
  刷新笔记本索引: 'Refresh notebook index',
  '刷新笔记本索引失败：{err}': 'Failed to refresh the notebook index: {err}',
  '新笔记本已经使用唯一目录 ID；这里把旧笔记本的可读目录名也升级成 ID。升级后改名只改映射表，不再搬动文件。笔记内容不受影响。':
    'New notebooks already use unique folder IDs. This also upgrades the readable folder names of older notebooks to IDs. After that, renaming only updates the mapping table instead of moving files. Note content is untouched.',
  '已把 {n} 个旧笔记本升级为唯一目录 ID': 'Upgraded {n} legacy notebooks to unique folder IDs',
  '所有笔记本都已使用唯一目录 ID': 'Every notebook already uses a unique folder ID',
  '正在刷新…': 'Refreshing…',
  重新下载远端: 'Re-download from remote',
  '重新下载远端仓库？': 'Re-download the remote repo?',
  重新统计: 'Recalculate',
  附件上限已保存: 'Attachment limit saved',
  附件大小上限: 'Attachment size limit',
  '附件大小上限（MB）': 'Attachment size limit (MB)',
  '隐私说明：AI 只会收到你主动选中的文字或光标前的片段，不会收到整库笔记；发送内容也不会进入 Git 仓库。':
    'Privacy: AI receives only the text you select or the snippet before the cursor—never your whole notebook. Sent content never enters the Git repo.',
  '隐私说明：应用不收集任何使用数据，也不会把笔记发送到除你自己仓库以外的任何地方。搜索索引只存在内存中。':
    'Privacy: the app collects no usage data and sends notes nowhere except your own repo. The search index exists only in memory.',
  隐藏: 'Hide',
  隐藏令牌: 'Hide token',
  隐藏密钥: 'Hide key',
  隐藏待办浮窗: 'Hide task card',
  '隔一段时间检查另一台设备的修改，默认 60 分钟。窗口回到前台时会立即检查一次，所以只在一台电脑上写笔记时不用调得很短。每次检查都是一次拉取，平台会计入请求次数；拉取不会产生新提交，不会让仓库变大。':
    'Checks your other devices for changes on an interval, 60 minutes by default. It also checks as soon as the window comes back to the foreground, so you do not need a short interval when writing on only one computer. Each check is one pull and counts as a request on the platform; pulling creates no commits and does not grow the repo.',
  默认: 'Default',
  默认即可: 'Keep the default',
  '（推荐）': ' (Recommended)',
  '（读取用户信息），生成后复制到这里。': '(read user info), then copy it here.',
  '（项目）和': '(projects) and',

  // 动态标签与 Git 提示
  仅保存在本地: 'Saved locally only',
  '已保存，等待上传': 'Saved, waiting to upload',
  正在同步: 'Syncing',
  已是最新: 'Up to date',
  上次同步失败: 'Last sync failed',
  当前离线: 'Offline',
  有一处改动需要确认: 'One change needs review',
  窄: 'Narrow',
  中: 'Medium',
  宽: 'Wide',
  '智谱 GLM': 'Zhipu GLM',
  通义千问: 'Qwen',
  '本地 Ollama': 'Local Ollama',
  '中文文笔自然，价格也低': 'Natural Chinese writing at low cost',
  '中文理解扎实，响应快': 'Solid Chinese comprehension, fast responses',
  长文本与中文场景表现均衡: 'Balanced for long text and Chinese use',
  '超长上下文，整篇笔记都读得下': 'Very long context — reads a whole note',
  '通用能力强，听指令准': 'Strong general ability, follows instructions well',
  '完全离线，内容不出本机': 'Fully offline, nothing leaves this device',
  '任意兼容 OpenAI 协议的服务': 'Any OpenAI-compatible service',
  '待办 AI 总结': 'Todo AI summary',
  'AI 润色': 'AI polish',
  'AI 写作对话': 'AI writing chat',
  '生成 AI 小应用': 'Generate AI mini-app',
  导入应用提示词: 'Import app prompt',
  '待办回顾下方「AI 一键总结」使用的系统提示词': 'System prompt used by “AI summary” under todo review',
  '编辑器里选中文字后点 ✨ 润色时使用': 'Used when you select text and click ✨ polish in the editor',
  '编辑器里让 AI 顺着光标继续写时使用': 'Used when you ask AI to continue writing from the cursor',
  '编辑器右下角「AI 写作」聊天窗使用的系统提示词（引用内容会随消息一起发送）':
    'System prompt for the “AI writing” chat at the bottom right (quoted content is sent with each message)',
  站内生成和继续修改小应用时发给模型的系统提示词:
    'System prompt sent to the model when generating or editing mini-apps',
  '「导入应用」里复制给 Claude、WorkBuddy 等外部 AI 的说明':
    'Instructions copied for Claude, WorkBuddy and other external AIs in “Import app”',
  写作助手: 'Writing assistant',
  '国内直连 · 私有仓库免费': 'Direct in China · free private repos',
  '国内访问快 · 私有仓库免费': 'Fast in China · free private repos',
  '全球通用 · 国内可能需要代理': 'Global · may need a proxy in China',
  回到首页: 'Go home',
  '搜索 / 命令面板': 'Search / command palette',
  快速切换笔记: 'Quick switch note',
  打开设置: 'Open settings',
  '显示 / 隐藏侧栏': 'Toggle sidebar',
  '显示 / 隐藏目录': 'Toggle outline',
  移动当前笔记: 'Move current note',
  导出当前笔记: 'Export current note',
  '现在还不能安装更新。': 'The update cannot be installed right now.',
  '打开 {label} 的 {owner}/{repo} 项目主页，点「设置」把「项目可见性」改为私有并保存，然后回来点「校验令牌」重新校验。':
    'Open the {label} project page for {owner}/{repo}, click “Settings”, change “Project visibility” to private and save, then come back and click “Verify token” again.',
  '打开 {label} 的仓库设置，把 {owner}/{repo} 的可见性改为 Private 并保存，然后回来点「校验令牌」重新校验。':
    'Open the {label} repo settings for {owner}/{repo}, change visibility to Private and save, then come back and click “Verify token” again.',
  '仓库地址没有更新成功。请再点一次；如果还是不行，先断开同步，再重新校验令牌连接。':
    'The repo URL was not updated. Try once more; if it still fails, disconnect sync and verify the token to connect again.',
  '仓库刚被其他设备更新过，再点一次同步就会自动合并。':
    'The repo was just updated from another device. Sync again and it will merge automatically.',
  '网络不通，没能连上仓库。检查网络后再点一次，仓库没建好也不会重复创建。':
    'No network, could not reach the repo. Check your connection and try again; an unfinished repo will not be created twice.',
  '网络不通，改动已保存在本地，联网后会自动补同步。':
    'No network. Changes are saved locally and will sync automatically once you are back online.',
  '令牌没有权限访问这个仓库。请确认令牌未过期，且具备仓库读写权限。':
    'The token has no access to this repo. Check that it has not expired and has read/write permission.',
  '远端仓库不存在或令牌看不到它。请先点「校验令牌」确认仓库地址。':
    'The remote repo does not exist or the token cannot see it. Click “Verify token” to confirm the repo address.',
  '仓库里已有同名文件，内容和本地这份不一样，所以没有直接覆盖。建议在设置底部改用「下载仓库覆盖本地」（会先备份本地笔记），或先把本地笔记改名再连接。':
    'The repo already has a file with the same name but different content, so it was not overwritten. Use “Download repo and overwrite local” at the bottom of settings (local notes are backed up first), or rename the local note before connecting.',
  '仓库和本地都有同名文件且内容不同，已保留两份，请打开「冲突副本」合并。':
    'The repo and local copy both have a file with the same name but different content. Both were kept; open the “conflict copy” to merge.',
  '提交缺少作者信息。请再试一次；如果反复出现，导出诊断日志发给开发者。':
    'The commit is missing author info. Try again; if it keeps happening, export a diagnostics log and send it to the developer.',
  '还有未合并的文件，先在仓库目录里处理完冲突，再点一次同步。':
    'There are still unmerged files. Resolve the conflicts in the repo folder, then sync again.',
  '这个仓库的 Git 服务返回了无法识别的响应，请确认仓库地址是 https 开头、没有被重定向到登录页。':
    'The repo’s Git service returned an unrecognized response. Make sure the URL starts with https and is not redirected to a login page.',
  '客户端内部出错了，和令牌、仓库都无关。请把下面的技术细节发给开发者。':
    'An internal client error occurred, unrelated to the token or repo. Send the technical details below to the developer.',
  '本地笔记目录不可写（可能被其他程序占用、磁盘已满或没有权限）。到「设置 → 常规 → 笔记存储位置」点「打开」确认这个文件夹能正常写入后再试。':
    'The local notes folder is not writable (another app may be using it, disk may be full, or permission is missing). Go to Settings → General → Notes storage location, click “Open”, confirm the folder is writable, then try again.',
  '连接没有成功。请检查仓库是否已创建、令牌是否有读写权限，然后再点一次。':
    'Connection failed. Check that the repo exists and the token has read/write permission, then try again.',
  '同步没有成功。请检查网络和令牌权限，稍后再试；本地内容不会丢。':
    'Sync failed. Check your network and token permission and try again later; local content will not be lost.',

  // workflow 权限 / 云端推送
  '令牌缺少 workflow 权限，GitHub 不允许它创建或修改云端推送的工作流，导致笔记同步也被拦住。请到令牌设置里补上：经典令牌勾选 workflow，细粒度令牌把 Workflows 设为读写；保存后再同步一次。不想开云端推送的话，可在同步设置里一键关闭并恢复同步。':
    'The token lacks workflow permission, so GitHub will not let it create or modify the cloud push workflow, which also blocks note sync. Grant it in the token settings: check workflow for a classic token, or set Workflows to read and write for a fine-grained token, then sync again. If you do not need cloud push, you can turn it off and restore sync with one click in sync settings.',
  '令牌缺少 workflow 权限，云端推送未开启': 'The token lacks workflow permission; cloud push was not enabled',
  '令牌缺少 workflow 权限（本机保存的令牌当前只有：{scopes}），云端推送未开启':
    'The token lacks workflow permission (the token saved on this device only has: {scopes}); cloud push was not enabled',
  '本机保存的这个令牌没有 workflow 权限，暂时无法开启云端推送。请在 GitHub 令牌页确认已勾选 workflow 并点过 Update token；如果令牌重新生成过，还要到「同步」页的「更新授权令牌」里粘贴保存一次。':
    'The token saved on this device lacks workflow permission, so cloud push cannot be enabled yet. On the GitHub token page, make sure workflow is checked and that you clicked Update token; if you generated a new token, paste and save it under “Update access token” on the Sync page.',
  去同步页更新令牌: 'Update token on Sync page',
  '令牌没有 workflow 权限，云端推送的工作流文件挡住了笔记同步。':
    'The token lacks workflow permission, so the cloud push workflow file is blocking note sync.',
  '云端推送是可选功能，不应该拖累笔记同步。补上权限后两者都能继续用：经典令牌勾选 workflow，细粒度令牌把 Workflows 设为读写；暂时不想开云端推送，也可以直接关闭它，马上恢复同步。':
    'Cloud push is optional and should not drag down note sync. Grant the permission and both keep working: check workflow for a classic token, or set Workflows to read and write for a fine-grained token. If you do not need cloud push for now, turn it off to restore sync immediately.',
  去补令牌权限: 'Grant token permission',
  关闭云端推送并恢复同步: 'Turn off cloud push and restore sync',
  '恢复时会丢掉尚未上传的自动提交记录，笔记内容不会变；云端推送会自动关闭，之后可以重新开启。':
    'Recovery discards auto-commits that were not uploaded yet; note content is unchanged. Cloud push turns off automatically and can be re-enabled later.',
  '在平台改了令牌权限、或重新生成了令牌后，在这里粘贴保存即可，不用断开重连。保存后会立即重新同步。':
    'After changing token permissions on the platform, or generating a new token, paste and save it here; no need to disconnect. Sync retries immediately after saving.',
  粘贴新的访问令牌: 'Paste a new access token',
  新的授权令牌: 'New access token',
  保存并同步: 'Save and sync',
  先粘贴新的令牌: 'Paste the new token first',
  '令牌已更新，正在重新同步': 'Token updated; syncing again',
  令牌校验没有通过: 'Token verification failed',

  '旧版云端推送只能用上面的「关闭并删除工作流」':
    'Legacy cloud push can only be turned off with “Turn off and delete workflow” above',
  '这个工作区连接的不是 GitHub。GitCode 的云端定时任务不稳定，新版本已停止支持；开启中的旧配置会在下次同步时自动关闭，并删除仓库里的工作流、摘要和发送脚本。也可以现在点下面的按钮立即关闭。':
    'This workspace is not connected to GitHub. GitCode’s scheduled jobs are unreliable, so this version no longer supports GitCode cloud push. An enabled legacy setup is turned off on the next sync, deleting the repo’s workflow, digest, and send script. You can also turn it off now with the button below.',
  '云端推送（旧配置）': 'Cloud push (legacy)',
  '仓库：{repo} · 配置时间 {time}（北京时间）。同一群里每天收到两条汇总，通常就是有两个仓库都开着云端推送，这里是其中一个。':
    'Repo: {repo} · configured time {time} (Beijing). If the group receives two digests a day, two repos usually have cloud push enabled; this is one of them.',
  未知仓库: 'Unknown repo',
  '关闭后需要同步一次，删除才会提交到远端；如果同步失败，也可以到仓库网页手动删除 .gitcode/workflows/glimnote-push.yml。':
    'After turning it off, sync once so the deletion reaches the remote. If sync fails, delete .gitcode/workflows/glimnote-push.yml manually on the repo website.',
  关闭并删除工作流: 'Turn off and delete workflow',

  // 待办状态与尾项
  低优先级: 'Low priority',
  '到点提醒…': 'Remind at due time…',
  '已存入 inbox': 'Saved to inbox',
  已存入灵感: 'Saved to inspiration',
  已撤销这次速记: 'Quick capture undone',
  改为待处理: 'Mark as to-do',
  '改日期…': 'Change date…',
  普通优先级: 'Normal priority',
  '设为{status}': 'Set to {status}',
  高优先级: 'High priority',
  全部状态: 'All statuses',

  // 标题栏同步状态
  继续同步: 'Resume sync',
  开启同步: 'Enable sync',
  '自动同步说明：多久上传一次、保存在哪里': 'Auto-sync info: how often it uploads and where it is saved',
  '多久自动上传一次？查看保存与上传说明': 'How often does it upload? View save & upload info',
  自动同步说明: 'Auto-sync info',
  '自动同步：每 {n} 分钟上传一次': 'Auto-sync: uploads every {n} min',
  '现在：已保存在本机，{eta}。不用手动点。': 'Now: saved on this device, {eta}. No need to click.',
  '本地保存：': 'Local save: ',
  '停止打字约 0.7 秒后自动写入这台电脑。断网、没登录都不影响，每篇笔记还会保留最近 40 个历史版本。':
    'About 0.7s after you stop typing, changes are written to this computer. Offline or signed out, it still works, and each note keeps its last 40 versions.',
  '云端上传：': 'Cloud upload: ',
  '有改动后最多等 {n} 分钟，把这段时间的修改合并成一次 Git 提交再上传。可在「设置 → 同步 → 自动提交」调整。':
    'After a change, it waits up to {n} min, then combines this period’s edits into one Git commit and uploads. Adjust under Settings → Sync → Auto commit.',
  '想马上上传：': 'Upload now: ',
  按: 'press',
  '，或点左上角的「已保存」。关窗到托盘、退出程序前也会自动提交一次。':
    ', or click “Saved” at the top left. It also commits once when you close to the tray or quit.',
  '为什么不实时提交：Git 每提交一次，都会把改动文件的完整副本存进历史，图片和附件也算在内。Gitee 免费仓库只有 500MB，提交太密会很快占满；合并提交不会影响本地保存，也不影响历史版本回滚。':
    'Why not commit in real time: every Git commit stores a full copy of changed files in history, including images and attachments. A free Gitee repo is only 500MB, so frequent commits fill it quickly. Combining commits does not affect local saving or version rollback.',
  即将自动上传: 'Uploading shortly',
  '约 {n} 小时后自动上传': 'Auto-uploads in about {n} h',
  '约 {n} 分钟后自动上传': 'Auto-uploads in about {n} min',
  即将上传: 'Uploading shortly',
  '约 {n} 小时后上传': 'Uploads in about {n} h',
  '约 {n} 分钟后上传': 'Uploads in about {n} min',
  '已保存到本机，{eta}，点击立即上传': 'Saved on this device, {eta}. Click to upload now',
  '已保存到本机，{eta}。不用手动点；想马上上传可点这里或按 Ctrl+Shift+S':
    'Saved on this device, {eta}. No need to click; to upload now, click here or press Ctrl+Shift+S',
  '点击立即同步（Ctrl+Shift+S）': 'Click to sync now (Ctrl+Shift+S)',
  '单篇窗口 · 修改会自动保存': 'Single-note window · changes save automatically',
  萤光笔记: 'Glimnote',

  // 杂项与导入提示
  'tag:灵感': 'tag:idea',
  'in:日记': 'in:diary',
  完成待办: 'Mark task done',
  冲突副本: 'Conflict copy',
  '把已完成的待办移到回收站？': 'Move completed tasks to Trash?',
  '回收站保留 30 天，随时可以恢复。': 'Trash keeps items for 30 days and can be restored anytime.',
  清理: 'Clean up',

  // 标签与日期
  '近 30 天': 'Last 30 days',
  纯文本: 'Plain text',
  其它: 'Other',

  // 导入与密码错误提示
  '「{name}」不是有效的 zip 文件，或者已经损坏。': '“{name}” is not a valid zip file, or it is corrupted.',
  'zip 里有 {n} 个文件，超过 {max} 个上限。请只保留这个应用用到的文件。':
    'The zip contains {n} files, over the limit of {max}. Keep only the files this app uses.',
  '压缩包解压后体积过大（超过 20MB），请精简后再导入。':
    'The extracted archive is too large (over 20MB). Slim it down and import again.',
  '一次只能导入一个 zip。把应用打包成一个 zip 再试。':
    'You can import only one zip at a time. Pack the app into a single zip and try again.',
  'zip 里已经有全部文件了，不用再叠加其它文件。只选这一个 zip 就行。':
    'The zip already contains all files; no need to add others. Just select this zip.',
  '一次选了 {n} 个文件，超过 {max} 个上限。只保留这个应用用到的文件。':
    'You selected {n} files, over the limit of {max}. Keep only the files this app uses.',
  '「{name}」有 {size}MB，超过 4MB。压缩一下或换一张小图。':
    '“{name}” is {size}MB, over 4MB. Compress it or use a smaller image.',
  '没找到 HTML 入口。如果应用有多个文件，请选择包含 index.html 的整个文件夹，或打包成 zip。':
    'No HTML entry found. If the app has multiple files, select the whole folder containing index.html, or pack it into a zip.',
  '这个文件夹里有几个 HTML，分不清哪个是首页。把要用的那个改名为 index.html，或者只选它一个文件。':
    'This folder has several HTML files and the entry page is unclear. Rename the one you want to index.html, or select only that file.',
  从外部导入的小应用: 'App imported from outside',
  '先选择要导入的文件。': 'Select the files to import first.',
  '这个 HTML 不完整，缺少 <!doctype html> 或 <html>。让 AI 重新输出一个完整页面吧。':
    'This HTML is incomplete: it needs <!doctype html> or <html>. Ask the AI to output a complete page.',
  '合并后 {size}KB，超过 {max}KB。让 AI 精简代码，或把大图换成 emoji 再来。':
    'After bundling it is {size}KB, over {max}KB. Ask the AI to simplify the code, or replace large images with emoji.',
  '这个应用需要联网或读取本地数据，为了安全不能导入。按下面的提示改一下，或复制提示词让 AI 重做：':
    'This app needs network access or local data, so it cannot be imported for safety. Fix the issues below, or copy the prompt and ask the AI to redo it:',
  '当前环境不支持安全哈希，无法使用密码锁':
    'This environment does not support secure hashing, so the password lock cannot be used',
  '密码至少 {n} 位': 'Password must be at least {n} characters',
  '恢复码不对，检查一下有没有抄错字符': 'The recovery code is incorrect; check for mistyped characters',
  当前密码不对: 'The current password is incorrect',
  '密码不对，密码锁没有关闭': 'Incorrect password; the lock was not disabled',
  '这个地址不是有效的 http / https 网址': 'This is not a valid http / https URL',
  '系统没能打开这个网址（可能没有默认浏览器）': 'The system could not open this URL (there may be no default browser)',
  '浏览器拦截了新窗口，请允许弹窗后重试': 'The browser blocked the new window. Allow pop-ups and try again',

  // 待办回顾导出
  '待办回顾 · {date}': 'Task review · {date}',
  '待办回顾 · {date}（{range}）': 'Task review · {date} ({range})',
  '完成 {n} 条：{breakdown}': 'Completed {n} tasks: {breakdown}',
  '完成 {n} 条': 'Completed {n} tasks',
  小结: 'Summary',
  '# 待办导出 · {date}': '# Task export · {date}',
  '范围：{range} · 共 {n} 条': 'Range: {range} · {n} total',
  '完成 {when}': 'Completed {when}',
  '优先级 {level}': 'Priority {level}',
  '分类 {name}': 'Category {name}',
  '标签 {tags}': 'Tags {tags}',
  '截止 {date}': 'Due {date}',

  // 导出
  '萤光笔记-{date}.zip': 'Glimnote-{date}.zip',
  '导出自 萤光笔记 · {date}': 'Exported from Glimnote · {date}',

  // 聊天与分类
  '【引用内容】': '[Quoted content]',
  '分类：{name}': 'Category: {name}',

  // 智能视图标签
  含图片: 'With images',
  时间轴: 'Timeline',

  // 颜色、分组与应用示例
  '导出为 Markdown': 'Export as Markdown',
  '待办清单-{date}.md': 'Tasks-{date}.md',
  已导出当前清单: 'Current list exported',
  清理已完成: 'Clean up completed',
  还没有已完成的待办: 'No completed tasks yet',
  '已把 {n} 条已完成移到回收站': 'Moved {n} completed tasks to Trash',
  查看: 'View',
  清理失败: 'Cleanup failed',

  // 提示消息
  '分组「{name}」已删除，入口已移到其他分组': 'Group “{name}” deleted; its entries were moved to another group',
  '分组「{name}」和其中的入口已删除': 'Group “{name}” and its entries were deleted',
  '已导入「{name}」，先预览再保存': 'Imported “{name}”; preview it before saving',
  '已打开「{name}」': 'Opened “{name}”',

  // 图片提示
  '图片超过 {n}MB 上限（平台单文件限制），已跳过': 'Image over the {n}MB limit (platform per-file limit); skipped',

  // Git 网络提示
  '桌面客户端版本过旧，缺少网络代理能力，请更新到最新版本后再连接。':
    'The desktop app is outdated and lacks the network proxy. Update to the latest version, then connect again.',
  网络请求失败: 'Network request failed',
  '一次同步的数据超过 128MB，请把大附件移出笔记仓库后再试。':
    'A single sync exceeds 128MB. Move large attachments out of the notes repo and try again.',
  'Git 请求被安全策略拦截（{code}）': 'The Git request was blocked by the security policy ({code})',

  // 灵感整理
  '灵感整理 · {date}': 'Ideas · {date}',

  // 文件名
  '未命名-{date}': 'Untitled-{date}',

  // 外链图片转存七牛云
  转存到七牛云: 'Save to Qiniu Cloud',
  上传到七牛云: 'Upload to Qiniu Cloud',
  外链图片转存七牛云: 'Save remote images to Qiniu',
  把本页所有外链图片转存到七牛云: 'Save all remote images on this page to Qiniu Cloud',
  '先配置七牛云，再回来转存外链图片': 'Set up Qiniu Cloud first, then save remote images',
  '云存储开关是关着的，先在设置里打开再转存': 'Qiniu Cloud is turned off. Enable it in Settings first',
  本页没有第三方图片链接: 'No third-party image links on this page',
  '正在转存外链图片 {done}/{total}': 'Saving remote images {done}/{total}',
  '已转存 {n} 张外链图片到七牛云': 'Saved {n} remote image(s) to Qiniu Cloud',
  '有 {n} 张图片转存失败：{reason}': '{n} image(s) failed to save: {reason}',
  未知原因: 'Unknown reason',
  '图片已上传，但笔记里没找到对应链接，请刷新后再试':
    'Upload succeeded, but the link was not found in this note. Refresh and try again.',
  '已转存到七牛云，笔记里的链接已替换': 'Saved to Qiniu Cloud; links in the note were updated',
  '图片已上传到七牛云，但笔记里没找到对应链接，请刷新后再试':
    'Uploaded to Qiniu Cloud, but the link was not found in this note. Refresh and try again.',
  '上传后，笔记里的外链图片会换成七牛云地址，不再依赖原网站。':
    'After saving, remote image links in this note will point to Qiniu Cloud instead of the original website.',
  '图片会先下载，再上传到七牛云': 'The image will be downloaded, then uploaded to Qiniu Cloud',
  '原网站以后删图或开启防盗链，也不影响这篇笔记；转存失败时会保留原来的链接。':
    'If the original site deletes the image or enables hotlink protection later, this note will still work. Failed transfers keep the original link.',
  归入分类: 'Category',
  不归类: 'No category',
  转存外链图片到七牛云: 'Save remote images to Qiniu Cloud',
  '本页有 {n} 张第三方图片，将逐张下载后上传到七牛云。':
    'This page has {n} third-party image(s). Each will be downloaded and uploaded to Qiniu Cloud.',
  上传后可在素材库里按分类管理: 'Manage these uploads by category in the asset library',
  '不选分类也可以，之后在素材库里批量归类；转存失败的单张会保留原链接。':
    'You can skip the category and sort them later in the asset library. Failed images keep their original links.',
  开始转存: 'Start',
  本页没有外链图片: 'No remote images on this page',
  '这段笔记里没有需要转存的第三方图片，不用上传。':
    'There are no third-party images to save in this note, so nothing will be uploaded.',
  '本页检测到 {n} 张外链图片，逐张下载后会上传到七牛云。请确认数量无误再开始。':
    'Found {n} remote image(s) on this page. Each will be downloaded and uploaded to Qiniu Cloud. Please confirm the count before starting.',
  没有检测到需要转存的第三方图片: 'No third-party images to save',
  '如果刚粘贴了外链图片，等图片加载出来再试一次。':
    'If you just pasted a remote image, wait for it to load and try again.',
  '确认转存 {n} 张': 'Save {n} image(s)',
  '逐张下载后上传到七牛云，笔记里的链接会自动替换。':
    'Each image will be downloaded and uploaded to Qiniu Cloud, and links in the note will be replaced automatically.',
  张外链图片待转存: 'remote image(s) to save',
  '逐张下载后上传，失败的单张保留原链接。':
    'Uploaded one by one; images that fail keep their original links.',
  '其中 {n} 张飞书临时图片已过期': '{n} Feishu temporary image(s) have expired',
  '飞书这类链接通常 1 小时后失效，直接转存会失败。请回到飞书重新复制图片，或先把图片另存到本地再插入。':
    'Feishu links like these usually expire after about 1 hour, so saving them will fail. Copy the images again from Feishu, or save them locally and insert them again.',
  '飞书临时图片链接已过期（通常 1 小时内失效）。请回到飞书重新复制图片，或先把图片另存到本地再插入':
    'The Feishu temporary image link has expired (usually within 1 hour). Copy the images again from Feishu, or save them locally and insert them again.',

  // 笔记排序
  排序方式: 'Sort order',
  修改时间: 'Last modified',
  标题: 'Title',
  按标题: 'By title',
  自定义顺序: 'Custom order',
  拖动笔记调整顺序: 'Drag notes to reorder',
  移到最前: 'Move to top',
  移到最后: 'Move to bottom',

  // 提交前风控弹窗（异常 / 大量改动确认）
  '这次改动看起来不太寻常，先确认再上传': 'This change looks unusual — please confirm before uploading',
  '同步前检查发现，本次要提交的内容可能会覆盖云端仓库里正常的笔记或配置。为了避免线上数据再次被覆盖，已暂停上传，请先核对下面的摘要。':
    'The pre-upload check found that this commit may overwrite normal notes or settings in the cloud repository. Uploading has been paused so online data is not overwritten again — please review the summary below first.',
  '共 {n} 个文件改动': '{n} file(s) changed in total',
  '修改 {n}': 'Modified {n}',
  '删除 {n}': 'Deleted {n}',
  '新增 {n}': 'Added {n}',
  '「暂不上传」会保留本地改动并暂停自动同步，等你改完后再手动同步；「仍然提交并上传」会把上面的改动直接推送到云端，其他设备随后也会同步到这些变化。':
    '"Don\'t upload now" keeps the changes locally and pauses auto-sync until you manually sync again; "Commit and upload anyway" pushes the changes above to the cloud, and other devices will sync them afterwards.',
  '正在提交并上传…': 'Committing and uploading…',
  '仍然提交并上传': 'Commit and upload anyway',
  '暂不上传（推荐）': "Don't upload now (recommended)",

  // 多设备同时使用：合并冲突的自动处理与提示
  '多台电脑同时使用': 'Using on several computers',
  '同一篇笔记同一时间只在一台电脑上编辑，换电脑前先点一次「立即同步」。两台电脑都改了同一篇，会自动另存一份「冲突副本」，两边内容都在；一台删除或改名、另一台同时在改时，按删除处理，另一台的改动会存进回收站。':
    'Edit a note on only one computer at a time, and click “Sync now” once before switching computers. If the same note is changed on two computers, a “conflict copy” is saved automatically so both versions are kept; if one computer deletes or renames a note while the other is still editing it, the deletion wins and the other edit is saved to Trash.',
  '有一处改动没能自动合并，自动同步已暂停。': 'One change could not be merged automatically, so auto-sync is paused.',
  '多数情况是两台电脑同时改了同一篇笔记，或一台改名 / 删除时另一台还在改。按下面任意一种方式处理后再点「立即同步」：在另一台设备上撤销那次改动；或直接重新下载远端（会先导出 ZIP 备份，本机还没推送的改动会丢）。':
    'This usually happens when two computers edit the same note at once, or one renames / deletes a note while the other is still editing it. Do one of the following, then click “Sync now”: undo that change on the other device, or re-download from remote (a ZIP backup is exported first; local changes not yet pushed will be lost).',
  '再试一次同步': 'Try syncing again',
  待办回收站: 'Task Trash',
  '打开待办回收站': 'Open Task Trash',
  '本机备份目录（{path}）': 'local backup folder ({path})',
  '另一台设备已删除{title}，本机对它的修改已存入{where}，需要时可以去恢复':
    'Another device deleted {title}; your edits to it were saved to {where} and can be restored from there',
  '另一台设备修改过{title}，但这篇已在本机删除；对方的修改已存入{where}':
    'Another device edited {title}, but it was deleted on this computer; that version was saved to {where}',
  '另一台设备改过{label}，已保留冲突副本，两边内容都在（同一篇笔记建议只在一台电脑上编辑）':
    'Another device changed {label}. A conflict copy was kept, so both versions are safe (edit a note on one computer at a time).',
  '另一台设备也改过同一处内容，自动合并没能完成': 'Another device also changed the same content, and it could not be merged automatically',
  去处理: 'Fix it',
};

function format(text: string, vars?: Record<string, string | number>) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (all, key) => (key in vars ? String(vars[key]) : all));
}

function loadLang(): Lang {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'zh';
  } catch {
    return 'zh';
  }
}

let current: Lang = loadLang();
const listeners = new Set<() => void>();

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang) {
  if (lang === current) return;
  current = lang;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* 隐私模式下写不了也不影响本次使用 */
  }
  applyDocumentLang();
  listeners.forEach((fn) => fn());
}

/** 让系统的拼写检查、字体回退和无障碍工具知道当前语言 */
export function applyDocumentLang() {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = current === 'en' ? 'en' : 'zh-CN';
  // 桌面端托盘菜单不在 React 里，单独把语言同步给主进程
  try {
    const bridge = (globalThis as { glimnote?: { setUiLang?: (l: Lang) => Promise<boolean> } }).glimnote;
    void bridge?.setUiLang?.(current);
  } catch {
    /* 网页版没有托盘 */
  }
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getLang, getLang);
}

export function t(zh: string, vars?: Record<string, string | number>): string {
  const text = current === 'en' ? (EN[zh] ?? zh) : zh;
  return format(text, vars);
}

/** 组件里用：语言切换时自动重渲染 */
export function useT() {
  useLang();
  return t;
}

applyDocumentLang();
