import type { Metadata } from "next";
import { LegalPage, operator, type Clause } from "@/features/site/legal";

export const metadata: Metadata = { title: "Terms", description: "The rules for using Shtat: accounts, AI employees, costs and responsibility.", alternates: { canonical: "/terms" } };

const clauses = (): Clause[] => [
  { title: "The agreement", text: [`These terms are between you and ${operator()}. By creating an account you accept them. If you create a company, you confirm that you may act for it.`] },
  { title: "Your account", text: ["Use an email you control and keep your password to yourself. The owner of a company decides who joins it and what each person may do. Tell us if you think someone else has access to your account."] },
  { title: "AI employees", text: [
    "AI employees are software. They can be wrong, miss something or sound sure without reason. Check their work before you rely on it, especially in legal, medical, financial and hiring matters.",
    "An AI employee never writes to your clients until a person in your company approves the message. Whoever approves it is responsible for it, as with any other message from the company.",
  ] },
  { title: "Plans and payment", text: [
    "You pay for the floors your company uses, monthly or yearly, in advance. The plan renews by itself until you cancel it. The price is shown before you pay. Sales tax may be added at checkout where the law requires it.",
    "A new floor is charged for the days left in the period. If you give up a floor or cancel, the change takes effect when the paid period ends. If a renewal fails, we keep the office open while the payment is retried, then close it. Your data stays.",
    "Polar sells the plan to you as the merchant of record: it takes the payment, handles sales tax and issues invoices. For a refund, write to us or to Polar.",
  ] },
  { title: "Costs of AI services", text: ["You connect AI services with your own keys and pay those services directly under their terms. The office counts spending from the prices you enter, so it is an estimate. The monthly limit stops new work, but a step already running may finish slightly over it."] },
  { title: "Your content", text: ["What your company puts in the office stays yours, and so do the results. You give us only the permission needed to store it, show it to your people and pass it to the services you connect."] },
  { title: "What is not allowed", text: ["Breaking the law, sending spam, collecting other people’s data without a basis, trying to reach another company’s office, or overloading the service. We may suspend an account that does this, and will say why unless the law forbids it."] },
  { title: "The service", text: ["We work to keep the office open and your data safe, but we can’t promise it will never be interrupted. Keep your own copy of what matters: the owner can download all data at any time."] },
  { title: "Leaving", text: ["You can leave a company, delete your account or delete the company at any time in Settings. Deleting a company also ends its plan and can’t be undone."] },
];

export default function Page() {
  return <LegalPage room="deals" title="Terms" lead="The rules of the building, in plain words." clauses={clauses()} />;
}
