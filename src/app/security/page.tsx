import type { Metadata } from "next";
import { LegalPage, type Clause } from "@/features/site/legal";

export const metadata: Metadata = { title: "Security", description: "How Shtat separates companies, protects keys and keeps AI employees inside their limits.", alternates: { canonical: "/security" } };

const clauses: Clause[] = [
  { title: "Companies are separated in the database", text: ["Every record belongs to one company, and the database itself checks this on each query with row-level security. A mistake in the application is not enough to show one company the data of another."] },
  { title: "Keys", text: ["Keys to AI services are encrypted with AES-256-GCM, using a separate key for each company. After saving, a key can be replaced or deleted but never read back in the interface."] },
  { title: "Signing in", text: [
    "Passwords are hashed with scrypt. You can add a second step with a code from an authenticator app. Attempts to guess a password are slowed down and then blocked for a while.",
    "You can see every device you are signed in on and end the other sessions. Changing the password ends them too.",
  ] },
  { title: "What an AI employee can’t do", text: [
    "It can’t send anything to a client without a person’s approval. It has only the tools you switched on. It can open web pages, but never addresses inside a private network, and links only from what your people wrote or what search returned.",
    "Text from websites, clients and documents is treated as information, not as orders. The address of a reply is taken from the conversation itself, never from the words of the model.",
  ] },
  { title: "Records", text: ["The log keeps who gave a task, who approved an action and who changed access. The application itself is not able to edit or delete those records."] },
  { title: "Found a problem?", text: ["Please write to us before telling others, and give us a reasonable time to fix it. Use your own test company, don’t touch other people’s data, and we won’t take action against you for good-faith research."] },
];

export default function Page() {
  return <LegalPage room="settings" title="Security" lead="How the walls between offices work, and what an AI employee can’t do." clauses={clauses} />;
}
