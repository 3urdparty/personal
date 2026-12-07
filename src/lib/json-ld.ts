/**
 * schema.org JSON-LD builders (#13). Pure functions over plain inputs
 * so they can be unit-tested; components supply absolute URLs and
 * entry data.
 */

export type JsonLdPersonInput = {
  name: string
  url?: string
  image?: string
  email?: string
  bio?: string
  sameAs?: string[]
}

export function personJsonLd(person: JsonLdPersonInput) {
  return {
    "@type": "Person",
    name: person.name,
    ...(person.url ? { url: person.url } : {}),
    ...(person.image ? { image: person.image } : {}),
    ...(person.email ? { email: person.email } : {}),
    ...(person.bio ? { description: person.bio } : {}),
    ...(person.sameAs?.length ? { sameAs: person.sameAs } : {}),
  }
}

export function blogPostingJsonLd(input: {
  title: string
  description: string
  url: string
  image?: string
  datePublished: Date
  dateModified?: Date
  authors: JsonLdPersonInput[]
  publisher: JsonLdPersonInput
  keywords?: string[]
  language?: string
}) {
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: input.title,
    description: input.description,
    url: input.url,
    mainEntityOfPage: { "@type": "WebPage", "@id": input.url },
    ...(input.image ? { image: input.image } : {}),
    datePublished: input.datePublished.toISOString(),
    dateModified: (input.dateModified ?? input.datePublished).toISOString(),
    ...(input.language ? { inLanguage: input.language } : {}),
    ...(input.keywords?.length ? { keywords: input.keywords.join(", ") } : {}),
    ...(input.authors.length
      ? { author: input.authors.map(personJsonLd) }
      : {}),
    publisher: personJsonLd(input.publisher),
  }
}

export function breadcrumbJsonLd(items: { name: string; url: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  }
}

export function websiteJsonLd(input: {
  name: string
  url: string
  description: string
}) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: input.name,
    url: input.url,
    description: input.description,
  }
}

/**
 * Serialize a JSON-LD value for safe embedding in a `<script>` tag:
 * `<` is escaped so embedded markup cannot close the script element.
 */
export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replaceAll("<", "\\u003c")
}
