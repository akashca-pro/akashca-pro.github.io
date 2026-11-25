---
title: Markdown style guide
description: Every Markdown element this blog supports, on one page. A draft, so it only shows on the dev server.
pubDate: 2026-11-24
tags: [meta, writing]
draft: true
---

This post is a draft. It appears on the dev server and is left out of production builds. Use it to check how each element looks in light and dark mode, and copy from it when writing.

## Text

A paragraph with **bold**, *italic*, `inline code` and a [link](https://example.com).

> A blockquote. Use it for quotes and asides.

---

## Lists

- An unordered item
- Another item
  - A nested item

1. An ordered item
2. Another ordered item

### A third-level heading

Text under a third-level heading.

## Code

```ts
interface Post {
  title: string;
  tags: string[];
}

const published = (posts: Post[]) => posts.filter((post) => post.tags.length > 0);
```

```bash
# a long line, to check horizontal scrolling inside the code block
aws ram create-resource-share --name "db-network" --resource-arns "arn:aws:vpc-lattice:us-east-1:111122223333:servicenetwork/sn-0123456789abcdef0" --principals "444455556666"
```

```yaml
on:
  push:
    branches: [main]
```

## Table

| Tool | Purpose |
|---|---|
| Astro | Builds the site |
| Pagefind | Search |

## Image

![The placeholder cover from the hello-world post](../hello-world/cover.png)
