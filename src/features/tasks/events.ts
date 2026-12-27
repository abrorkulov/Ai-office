/** Как журнал называет события: «Вера сдаёт работу: …». */
export const EVENT: Record<string, string> = {
  "task.created": "ставит задачу", "task.start": "запускает работу", "task.step": "заканчивает шаг", "task.ready": "сдаёт работу", "task.accept": "принимает работу", "task.return": "возвращает на доработку", "task.done": "закрывает задачу", "task.reopen": "открывает снова", "task.cancel": "отменяет задачу", "task.edited": "меняет задачу", "task.note": "пишет в задаче",
  "signal.asked": "просит разрешения", "signal.green": "разрешает", "signal.red": "отказывает",
  "run.done": "отвечает", "run.failed": "не смог закончить", "run.cancelled": "останавливает работу", down: "сайт не отвечает",
  "doc.created": "добавляет документ", "doc.edited": "правит документ", "doc.deleted": "удаляет документ",
  "deal.created": "открывает сделку", "deal.moved": "двигает сделку", "deal.deleted": "удаляет сделку",
  "contact.created": "добавляет клиента", "contact.imported": "загружает клиентов", "contact.deleted": "удаляет клиента", "contact.call": "записывает звонок", "contact.meeting": "записывает встречу", "contact.letter": "записывает письмо", "contact.note": "оставляет заметку о клиенте",
  "staff.hired": "нанимает", "staff.fired": "увольняет", "staff.updated": "меняет настройки сотрудника", "rule.added": "добавляет правило", "rule.deleted": "убирает правило",
  "schedule.created": "ставит в расписание", "schedule.updated": "меняет расписание", "schedule.deleted": "убирает из расписания", "monitor.down": "замечает сбой", "monitor.up": "видит, что всё работает", "monitor.created": "ставит сайт под наблюдение",
  "connection.created": "подключает модель", "connection.deleted": "отключает модель", "connection.prices": "меняет цены модели", "channel.connected": "подключает канал", "channel.disconnected": "отключает канал", "budget.set": "меняет лимит расходов",
  "invite.created": "приглашает", "join.created": "создаёт ссылку для входа", "join.disabled": "отключает ссылку для входа", "member.joined": "приходит в компанию", "member.left": "уходит из компании", "org.transferred": "передаёт компанию", "export.all": "скачивает все данные компании", "member.removed": "убирает из компании", "member.role": "меняет роль", "member.reset": "сбрасывает пароль", "org.created": "создаёт компанию", "org.renamed": "переименовывает компанию",
  "2fa.enabled": "включает вход по коду", "2fa.disabled": "выключает вход по коду", export: "скачивает таблицу",
  "service.blocked": "закрывает компанию", "service.unblocked": "снова открывает компанию", "service.gift": "открывает офис без оплаты", "service.ungift": "возвращает обычный тариф", "service.floors": "меняет число этажей",
  "plan.started": "открывает офис: тариф оплачен", "plan.ended": "закрывает офис: тариф закончился", "plan.floors": "меняет число этажей", "plan.cancelled": "отменяет тариф", "plan.resumed": "возобновляет тариф",
};
/** Действия через инструменты уже описаны в самом событии, поэтому глагол у них общий. */
export const verbOf = (type: string) => EVENT[type] ?? (type.startsWith("tool.") ? "выполняет" : "отмечает");
