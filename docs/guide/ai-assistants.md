# AI assistants

An AI coding assistant writes Breeze code from what it remembers, and most of what it remembers
describes Breeze 1.x and 2.x. Breeze 3 changed enough of the API that such code often looks
right and fails: an adapter that is imported but never registered, a class constructed without
`new`, property names in the server's PascalCase where Breeze 3 now uses camelCase. The
[migration guide](/guide/migrating-from-2x) lists every change, but an assistant that doesn't
know it's out of date won't look there.

## IdeaBlade docs

[IdeaBlade docs](https://github.com/Breeze/ideablade-docs), from the team behind Breeze, is an
MCP server that gives the assistant the current documentation instead of its memory. It has:

- this site, with its guides and the complete API reference
- Breeze 3's code and tests, its release notes and every change from 2.x
- the [.NET server](https://breeze.github.io/breeze-server-v3/)'s guide and code
- [IdeaBlade Validation](/guide/validation#going-further-ideablade-validation) and the
  [TempHire](https://github.com/Breeze/temphire.angular) sample apps, in Angular and React

A search returns a few short passages, each with its source and a link, rather than whole pages:
one page of the API reference runs to 60,000 characters, for the one method the assistant needed.
That keeps the assistant's context free for your own code. For a sample app, it can search the
code too, and gets a few functions with their file and lines.

You run the server yourself. One Docker container holds it, its database and a local model that
makes the embeddings, so your assistant's questions stay on your machine. The exception is the
optional reranking, which sends a question and its candidate passages to Claude for better
results. MCP clients sign in with OAuth. A skill for
[Claude Code](https://claude.com/claude-code) tells it to look things up before it writes
Breeze code, rather than answering from memory.

## Set it up with Claude Code

1. **Run the server.** Follow
   [Run it in Docker](https://github.com/Breeze/ideablade-docs#run-it-in-docker) in its README.
   Then sign in to its admin page at `http://localhost:5280` and update each source once. The
   first update reads and embeds everything: about half an hour with an NVIDIA GPU, several
   hours on a CPU alone.

2. **Add the MCP server** to Claude Code, for every project:

   ```bash
   claude mcp add --transport http --scope user ideablade-docs http://localhost:5280/mcp
   ```

   Start a new session, run `/mcp`, choose `ideablade-docs` and sign in.

3. **Install the skill**, which comes as a plugin:

   ```bash
   claude plugin marketplace add Breeze/ideablade-docs
   claude plugin install ideablade-docs@ideablade-docs
   ```

   Then start a new session. Without the skill, Claude has the tools but often answers from
   memory anyway.

The README covers the rest: installing the skill for a whole team, adding sources, reranking,
and [the tools](https://github.com/Breeze/ideablade-docs#the-tools) the assistant gets.
