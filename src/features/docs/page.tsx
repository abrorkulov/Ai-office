"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { FileText, Mail, Plus, Search, Table2, type LucideIcon } from "lucide-react";
import clsx from "clsx";
import { when } from "@/shared/format";
import { useT } from "@/shared/i18n";
import { Button, Empty, Input, Modal, PageHead, Ready } from "@/ui/kit";
import { Paper } from "@/ui/paper";
import { Who } from "@/ui/person";
import { useDocs, type DocRow } from "../app/data";
import { Editor, Reader } from "./reader";

const KIND: Record<string, LucideIcon> = { letter: Mail, table: Table2, doc: FileText };
/** У каждого листа свой небольшой наклон: он зависит от документа и не меняется при обновлении. */
const tilt = (id: string) => ((parseInt(id.slice(0, 4), 16) % 9) - 4) * 0.32;

/** Стол с документами: слева папки, на столе настоящие листы. Открытый лист занимает весь стол. */
export function DocsPage() {
  const t = useT(), router = useRouter(), open = useSearchParams().get("doc");
  const [text, setText] = useState(""), [shelf, setShelf] = useState("all"), [add, setAdd] = useState(false);
  const words = useDeferredValue(text.trim()), q = useDocs(words);
  const show = (id: string | null) => router.replace(id ? `/app/docs?doc=${id}` : "/app/docs", { scroll: false });
  if (open) return <Reader key={open} id={open} close={() => show(null)} />;
  return (
    <div className="flex flex-1 flex-col">
      <PageHead title="Документы">
        <label className="relative w-full sm:w-80"><Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3" /><Input type="search" className="!pl-11" aria-label={t("Искать в документах")} placeholder={t("Искать по названию и тексту")} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <Button onClick={() => setAdd(true)}><Plus size={19} />{t("Новый документ")}</Button>
      </PageHead>
      <Ready q={q}>
        {(all) => {
          const folders = [...new Set(all.map((d) => d.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b));
          const shelves: { id: string; label: string; own?: boolean; list: DocRow[] }[] = [
            { id: "all", label: "Всё", list: all },
            { id: "pin", label: "На виду", list: all.filter((d) => d.pinned) },
            { id: "ai", label: "Сделали ИИ", list: all.filter((d) => d.ai) },
            { id: "check", label: "Ждут проверки", list: all.filter((d) => d.ai && !d.accepted) },
            ...folders.map((f) => ({ id: `f:${f}`, label: f, own: true, list: all.filter((d) => d.folder === f) })),
          ].filter((s) => s.id === "all" || s.list.length);
          const cur = shelves.find((s) => s.id === shelf) ?? shelves[0];
          return (
            <div className="flex flex-1 flex-col gap-8">
              <nav aria-label={t("Папки")} className="no-bar -mx-4 flex gap-x-7 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:gap-y-2 sm:px-0">
                {shelves.map((s) => (
                  <button key={s.id} type="button" aria-pressed={s.id === cur.id} onClick={() => setShelf(s.id)} className={clsx("head relative flex shrink-0 items-start gap-1.5 whitespace-nowrap pb-2 text-[clamp(30px,3vw,44px)] transition-opacity", s.id !== cur.id && "opacity-60 hover:opacity-100")}>
                    {s.id === cur.id && <motion.span layoutId="shelf" className="absolute inset-x-0 bottom-0 h-1 bg-ink" transition={{ type: "spring", stiffness: 380, damping: 36 }} />}
                    <span>{s.own ? s.label : t(s.label)}</span><span className="tnum font-sans text-sm font-semibold leading-none">{s.list.length}</span>
                  </button>
                ))}
              </nav>
              <section className="pb-10">
                {cur.list.length ? (
                  <ul className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-[repeat(auto-fill,minmax(230px,1fr))] sm:gap-x-9 sm:gap-y-11">
                    <AnimatePresence mode="popLayout">{cur.list.map((d, i) => <Item key={d.id} d={d} i={i} words={words} onOpen={() => show(d.id)} />)}</AnimatePresence>
                  </ul>
                ) : <Empty icon={FileText} title={text ? "Ничего не нашлось" : "Документов пока нет"} text={text ? "Попробуйте другое слово" : "Здесь появятся результаты работы. А ваши прайсы и регламенты помогут ИИ не выдумывать"} action={!text && <Button onClick={() => setAdd(true)}>{t("Добавить документ")}</Button>} />}
              </section>
            </div>
          );
        }}
      </Ready>
      <Modal open={add} onClose={() => setAdd(false)} title="Новый документ" wide><Editor close={() => setAdd(false)} saved={(id) => { setAdd(false); show(id); }} /></Modal>
    </div>
  );
}

/** Лист на столе: настоящий текст документа, только мелко. */
function Item({ d, i, words, onOpen }: { d: DocRow; i: number; words: string; onOpen: () => void }) {
  const t = useT(), Icon = KIND[d.kind] ?? FileText, turn = tilt(d.id);
  return (
    <motion.li layout initial={{ opacity: 0, y: -46, rotate: turn * 4 }} animate={{ opacity: 1, y: 0, rotate: 0 }} exit={{ opacity: 0, scale: 0.94 }} transition={{ type: "spring", stiffness: 210, damping: 25, delay: Math.min(i, 14) * 0.028 }}>
      <button type="button" onClick={onOpen} className="group block w-full text-left">
        <span aria-hidden className="sheet relative block aspect-[1/1.28] overflow-hidden rounded-[3px] shadow-[0_1px_1px_#2c080255,0_16px_24px_-8px_#2c0802aa] transition-[transform,box-shadow] duration-300 ease-out-soft [transform:rotate(var(--turn))] group-hover:shadow-[0_2px_2px_#2c080255,0_34px_44px_-12px_#2c0802cc] group-hover:[transform:translateY(-10px)_rotate(0deg)]" style={{ "--turn": `${turn}deg` } as React.CSSProperties}>
          {d.kind === "letter" && <span className="absolute right-3 top-3 grid h-9 w-8 place-items-center rounded-[2px] border border-dashed border-line-2 text-ink-3"><Mail size={14} /></span>}
          <span className="block px-[9%] pt-[10%]"><span className={clsx("head block text-[31px] !leading-[0.95]", d.kind === "letter" && "pr-9")}>{d.title}</span></span>
          <span className="block px-[9%] pt-2.5 text-[8.2px] leading-[1.5] [&_li]:pl-0 [&_ol]:pl-3 [&_p.head]:pt-0.5 [&_p.head]:text-[9.5px] [&_table]:text-[7.2px] [&_table]:[overflow-wrap:normal] [&_td]:py-[3px] [&_td]:pr-1.5 [&_th]:border-b [&_th]:py-[3px] [&_th]:pr-1.5 [&_ul]:pl-3 [&>div]:space-y-1.5"><Paper plain text={d.head || t("Документ пустой")} /></span>
          <span className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#eeece6] to-transparent" />
          {d.ai && !d.accepted && <span className="absolute bottom-3 left-[9%] rounded-[3px] bg-[#8a4b00] px-2 py-1 text-xs font-semibold text-white">{t("Ждёт проверки")}</span>}
          {d.pinned && <i className="absolute left-1/2 top-1.5 size-2.5 -translate-x-1/2 rounded-full bg-[#1a2f70] shadow-[0_3px_3px_#0005]" />}
        </span>
        <span className="mt-4 flex items-center gap-2.5">
          {d.ai ? <Who p={{ avatar: d.avatar, name: d.authorName }} size={30} /> : <Icon size={18} strokeWidth={1.7} className="mx-1 shrink-0 text-ink-3" />}
          <span className="min-w-0"><b className="block truncate text-sm leading-tight">{d.title}</b><span className="block truncate text-xs text-ink-2">{d.authorName}, {when(d.updatedAt)}</span></span>
        </span>
        {words && <span className="mt-2 line-clamp-3 block text-xs leading-relaxed text-ink-2"><Hit text={d.snippet} q={words} /></span>}
      </button>
    </motion.li>
  );
}

/** Найденные слова подсвечены: видно, почему документ попал в список. */
function Hit({ text, q }: { text: string; q: string }) {
  const words = q.split(/\s+/).filter((w) => w.length > 1).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!words.length) return text;
  return text.split(new RegExp(`(${words.join("|")})`, "gi")).map((x, i) => (i % 2 ? <mark key={i} className="rounded-[2px] bg-sun px-0.5 text-ground">{x}</mark> : x));
}
