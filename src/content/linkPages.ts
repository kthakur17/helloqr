import type { Accent, LinkItem } from "@/lib/types";

/**
 * Curated link pages at /l/<slug>: a card for a community or organisation that wants one QR for
 * all its accounts, with the links optionally grouped under headings. Edited here, not in the
 * dashboard, so they need no sign-in. A slug is permanent once its QR is printed.
 */
export interface LinkPage {
  title: string;
  subtitle: string;
  accent: Accent;
  /** Logo under public/, shown in the photo circle; without one the circle shows the title's initials. */
  logo?: string;
  /** A single section is shown without its heading; the card's title already names it. */
  sections: { title: string; links: LinkItem[] }[];
}

const link = (id: string, type: LinkItem["type"], value: string, label = ""): LinkItem => ({ id, type, value, label });

export const LINK_PAGES: Record<string, LinkPage> = {
  "gdg-indore": {
    title: "GDG Indore",
    subtitle: "Google Developer Group · Indore",
    accent: "blue",
    sections: [
      {
        title: "GDG Indore",
        links: [
          link("gdg-web", "website", "https://gdg.community.dev/gdg-indore/", "Website"),
          link("gdg-li", "linkedin", "https://www.linkedin.com/company/gdg-indore/"),
          link("gdg-ig", "instagram", "gdgindore"),
          link("gdg-x", "x", "GDG_Indore"),
        ],
      },
    ],
  },
  "gdg-cloud-indore": {
    title: "GDG Cloud Indore",
    subtitle: "Google Cloud developer community · Indore",
    accent: "sky",
    sections: [
      {
        title: "GDG Cloud Indore",
        links: [
          link("cloud-web", "website", "https://gdg.community.dev/gdg-cloud-indore/", "Website"),
          link("cloud-li", "linkedin", "https://www.linkedin.com/company/gdgcloudindore/"),
          link("cloud-ig", "instagram", "gdgcloudindore"),
        ],
      },
    ],
  },
  "ml-indore": {
    title: "Machine Learning Indore",
    subtitle: "Machine learning community · Indore",
    accent: "orange",
    sections: [
      {
        title: "Machine Learning Indore",
        links: [
          link("ml-web", "website", "https://www.commudle.com/communities/machine-learning-indore", "Website"),
          link("ml-li", "linkedin", "https://www.linkedin.com/company/machine-learning-indore/"),
          link("ml-ig", "instagram", "ml_indore"),
        ],
      },
    ],
  },
  "indore-tech-community": {
    title: "Indore Tech Community",
    subtitle:
      "Discover the power of community, technology, and innovation. Meet fellow builders, exchange ideas, participate in events, and be part of Indore's growing tech ecosystem.",
    accent: "teal",
    logo: "/logos/indore-tech-community.jpg",
    sections: [
      {
        title: "Indore Tech Community",
        links: [
          link("itc-wa", "whatsapp", "https://chat.whatsapp.com/EDTxeF2zQScLrgYTutf90M", "WhatsApp group"),
          link("itc-li-page", "linkedin", "https://www.linkedin.com/company/indore-tech-events/"),
          link("itc-ig", "instagram", "indore_tech_events_"),
          link("itc-x", "x", "indoretechevent"),
          link("itc-yt", "youtube", "VIVEK_DEV_HUB"),
        ],
      },
    ],
  },
  "wtm-indore": {
    title: "Women Techmakers Indore",
    subtitle: "Women Techmakers community · Indore",
    accent: "purple",
    sections: [
      {
        title: "Women Techmakers Indore",
        links: [
          link("wtm-li", "linkedin", "https://www.linkedin.com/company/wtmindore/"),
          link("wtm-ig", "instagram", "wtm_indore"),
        ],
      },
    ],
  },
};
