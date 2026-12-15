import type { Metadata } from "next";
import Link from "next/link";
import { Prose } from "@/components/Prose";
import { legal, owner } from "@/content/site";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "What HelloQR stores, who can see it, and how to download or delete it.",
};

export default function PrivacyPage() {
  return (
    <Prose
      eyebrow="Privacy policy"
      title="What we store, who sees it, and how to delete it"
      intro={<p>Effective {legal.effective}. Written in plain language; if anything is unclear, email us.</p>}
    >
      <section>
        <h2>Who we are</h2>
        <p>
          HelloQR is run by {owner.name}, an individual based in {owner.city}. For anything about your data, email{" "}
          <a href={`mailto:${owner.email}`}>{owner.email}</a>.
        </p>
      </section>

      <section>
        <h2>What we collect</h2>
        <ul>
          <li>
            <strong>From Google (or GitHub) sign-in:</strong> your name, email address, profile photo and an account ID. We never see
            your password, and HelloQR has no access to your email, contacts, calendar or files.
          </li>
          <li>
            <strong>What you put on your card:</strong> name, headline, roles, bio, photo, cover image, links, and, only if you add them, an email
            address and phone number. <strong>Your card is public</strong> to anyone who has your link or scans your QR code. If you choose
            &ldquo;Approve each person&rdquo;, your email and phone are kept in a private record instead, and only you and the people
            you approve can read it.
          </li>
          <li>
            <strong>Contact requests:</strong> when you ask someone for their email and phone, they receive your name, your HelloQR link if you
            have one, and your message. Only that person can see the request, and it stays until they or you remove it. If they decline,
            the record stays so the same person can&apos;t keep asking.
          </li>
          <li>
            <strong>Card stats:</strong> counts of views, QR scans, contact downloads, saves and link taps. These are only numbers; we
            don&apos;t record who viewed your card.
          </li>
          <li>
            <strong>People you save:</strong> their name, headline and small photo as shown on their card, where you met, and your
            note. Only you can see this list. HelloQR also reads each saved person&apos;s card when you open the list, so you see their
            current details.
          </li>
          <li>
            <strong>Details you share with a card owner:</strong> if you use &ldquo;Share your details&rdquo; on someone&apos;s card,
            the name, contact details, company, LinkedIn and note you enter are sent to that person only. You don&apos;t need an
            account to do this. To have them removed, ask that person, or email us with the card link.
          </li>
          <li>
            <strong>Feedback:</strong> what you write on the feedback page, the kind of feedback, the HelloQR page you came from, and
            your email if you choose to leave it. Only the person running HelloQR reads it.
          </li>
          <li>
            <strong>Technical data:</strong> our hosting providers process IP addresses and request logs to run the service and keep
            it secure; to stop spam, the &ldquo;Share your details&rdquo; form briefly keeps a count of submissions per IP address in
            memory, which is never stored. Your browser stores your QR-page settings, a short-lived note so one visit isn&apos;t
            counted twice, a copy of your own QR details so &ldquo;Show my QR&rdquo; works without a connection, and a list of the
            cards you opened on that device (name, headline, photo) so you can find someone again later. By default that list never
            leaves your browser. If you turn on &ldquo;Sync across my devices&rdquo; under Connections &rarr; Recently opened, a private
            copy (the same name, headline and photo, and when you opened it) is stored with your account so your other devices can
            show it. Only you can read it, and turning sync off or clearing the list deletes it.
          </li>
        </ul>
        <p>
          We don&apos;t use advertising, tracking cookies or third-party analytics, and we don&apos;t build profiles of what you do.
        </p>
      </section>

      <section>
        <h2>How we use it</h2>
        <p>
          Only to run HelloQR: showing your card, letting people save your contact or send you theirs, and showing your stats. We{" "}
          <strong>do not sell</strong> your data, show ads, or share it with anyone except the providers below that host the service.
        </p>
      </section>

      <section>
        <h2>Where it&apos;s stored</h2>
        <p>
          Accounts and data are stored with Google Firebase (Firebase Authentication and Cloud Firestore), and the website is hosted on
          Vercel. These providers may process data outside India, under their own security and privacy commitments.
        </p>
      </section>

      <section>
        <h2>How long we keep it</h2>
        <p>
          Until you change it or delete your account. Deleting your account removes your data from our live database straight away;
          copies in our providers&apos; logs or backups are cleared on their normal schedules.
        </p>
      </section>

      <section>
        <h2>Your choices and rights</h2>
        <ul>
          <li>Edit or remove anything on your card at any time from your dashboard.</li>
          <li>
            Download everything we hold about you: <Link href="/dashboard/account">Dashboard → Account → Download my data</Link>.
          </li>
          <li>
            Delete your account and data: <Link href="/dashboard/account">Dashboard → Account → Delete account</Link>. Your username is
            then retired and never given to anyone else, so old printed codes can&apos;t point to someone new.
          </li>
          <li>
            Under India&apos;s Digital Personal Data Protection Act, 2023 (and similar laws where you live) you can ask us to access,
            correct or erase your data, or raise a concern. Email <a href={`mailto:${owner.email}`}>{owner.email}</a> and we&apos;ll
            reply within 30 days.
          </li>
        </ul>
        <p>
          If someone saved your card before you deleted your account, their private copy (your name, headline and small photo) stays
          in their list until they remove it, much like a contact saved on their phone.
        </p>
      </section>

      <section>
        <h2>Age</h2>
        <p>HelloQR is for people aged {legal.minimumAge} and over. Please don&apos;t create an account if you are younger.</p>
      </section>

      <section>
        <h2>Changes</h2>
        <p>
          If we change this policy we&apos;ll update the date above, and for significant changes we&apos;ll say so on the site before
          they take effect.
        </p>
      </section>
    </Prose>
  );
}
