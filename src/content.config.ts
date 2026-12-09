import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const term = z.object({ name: z.string().min(1), url: z.string().startsWith('/'), tax: z.string() });
const img = z.object({ src: z.string().min(1), width: z.number().optional(), height: z.number().optional() });

// Required fields: a missing or wrong one fails the build.
const items = defineCollection({
  // generateId: entry ids are the file names (<id>.json); the default would use `slug`, which is not unique.
  loader: glob({ pattern: '*.json', base: './src/content/items', generateId: ({ entry }) => entry.replace(/\.json$/, '') }),
  schema: z.object({
    id: z.number().int(),
    title: z.string(),
    slug: z.string(),
    type: z.enum(['post', 'page', 'sermons', 'gallery']),
    date: z.string().regex(/^\d{4}-\d\d-\d\dT/),
    modified: z.string(),
    url: z.string().startsWith('/').endsWith('/'),
    lang: z.enum(['en']),
    categories: z.array(term),
    tags: z.array(term),
    speakers: z.array(term),
    cover: img.nullable(),
    headerImage: img.nullable(),
    audio: z.array(z.string()),
    video: z.array(z.string()),
    pdf: z.array(z.object({ href: z.string(), name: z.string(), bytes: z.number().nullable() })),
    images: z.array(img),
    excerpt: z.string(),
    template: z.string().nullable(),
    parent: z.number().nullable(),
    menuOrder: z.number(),
    children: z.array(z.number()),
    customTitle: z.string().nullable(),
    description: z.string().nullable(),
    isFrontPage: z.boolean(),
    isPostsPage: z.boolean(),
    oldUrls: z.array(z.string()),
    body: z.string(),
  }),
});

export const collections = { items };
