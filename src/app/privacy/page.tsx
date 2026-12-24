import type { Metadata } from "next";
import { LegalPage, operator, type Clause } from "@/features/site/legal";

export const metadata: Metadata = { title: "Privacy", description: "What Shtat stores, who receives it, and how to take it back or delete it.", alternates: { canonical: "/privacy" } };

const clauses = (): Clause[] => [
  { title: "Who is responsible", text: [`Shtat is run by ${operator()}. For the data a company keeps in its office (clients, deals, documents, messages), the company decides what is stored and why. We only process it on the company’s behalf.`] },
  { title: "What we store", text: [
    "About you: name, email, a one-way hash of your password, the companies you belong to, and the browser and last activity of each device you are signed in on.",
    "About the company: everything its people and AI employees put in the office, including tasks, documents, clients, deals, messages, schedules, site checks and the activity log.",
    "Keys to AI services and the Telegram bot token are encrypted before they are saved. After that, only the last four characters of a key are shown.",
  ] },
  { title: "Who receives data", text: [
    "The AI service your company connects. When an AI employee works, the task, its rules and the records it looks up are sent to that service with your company’s own key. What the service does with them is governed by your contract with it.",
    "Telegram, if your company connects a bot. Resend, which delivers our emails. Polar, which takes payments: it receives the payer’s name, email and company number, and collects card details itself, so we never see them. The hosting and database providers that run the service.",
    "We don’t sell data, show ads or use your company’s content to train models.",
  ] },
  { title: "Cookies", text: ["One cookie keeps you signed in. Your language is remembered in your browser. There are no analytics or advertising trackers."] },
  { title: "How long we keep it", text: [
    "Office data stays until your company deletes it. Results of site checks are removed after 90 days. A sign-in ends after 14 days without use, and one-time links stop working within a week.",
    "When the owner deletes the company, its data is removed from the database at once. When you delete your account, your sign-in and seats are removed, while the work you did stays with the company. Copies may remain in database backups until they expire.",
  ] },
  { title: "Your rights", text: ["You can change your name and email, see your devices, and delete your account in Settings, My account. The owner can download everything the company has as one file in Settings, Company. For anything else, write to us, or to the owner of the company whose office holds your data."] },
];

export default function Page() {
  return <LegalPage room="clients" title="Privacy" lead="What we store, who receives it, and how to take it back or delete it." clauses={clauses()} />;
}
