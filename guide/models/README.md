# Choosing a local model for MailDates

MailDates uses a local date parser to set dates and times. The language model suggests a short title for each dated passage. The user reviews the proposals before the app can save appointments.

**Qwen3 4B Instruct 2507 is the default.** It completed the six sample emails faster here and requires a smaller download. [Nanbeige4.3-3B](https://huggingface.co/Nanbeige/Nanbeige4.3-3B-GGUF) is available through the [optional model switch](../../README.md#local-models). It preserved both “first thing” qualifiers and used slightly less memory in this run.

## Local observations

| Metric | Qwen3 4B Instruct 2507 | Nanbeige4.3-3B |
| --- | ---: | ---: |
| Q4_K_M download, decimal GB | 2.50 | 2.79 |
| Median seconds per message | 22.25 | 40.91 |
| Peak process working set, MiB | 5,458 | 5,173 |
| Titles returned | 17/17 | 17/17 |
| Titles retaining a calendar date or clock time, including noon | 0/17 | 7/17 |
| Titles preserving “first thing” | 0/2 | 2/2 |

A date in a title can go stale if someone edits an appointment. Qwen also described a single campus tour period as weekly. Both models repeated the synthetic name “Alex Brown” and the word “Pirate” from an embedded instruction. Neither model has calendar access. Inspect titles for private information and misleading labels before saving or sharing them.

### Method and limits

We used [six synthetic English messages](emails.json) received on 16 December 2026. Each pair contains the subject and body. The [recorded titles and timings](results.json) follow the input order. One process per model ran each message once, in order, on an Intel Core Ultra 7 155H Windows PC with 32 GB RAM. Other work ran concurrently. The timer included parsing, model loading, inference and disposal. The memory figure is the process high-water mark reported by Node.js. This small exploratory test cannot establish a general ranking or performance on a 16 GB PC.

Both runs used node-llama-cpp 3.22.4, CPU inference, up to eight threads, an 8,192-token context, batch size 256, temperature zero and a constrained JSON response. Qwen used ChatML. Nanbeige used the Qwen chat wrapper with thinking discouraged. The [model registry](../../src/catalog.ts) pins the GGUF revisions and checksums.

The measurements used the [original extraction code](https://github.com/M-Colley/MailDates/blob/290dbcfddd1c0e9da27d1fa720f9fd5e5aad5661/src/model.ts) with the corresponding model file and wrapper. Since then, we have corrected the parsing of “14 June, first thing” and improved the removal of date, time and unsupported recurrence suffixes. Running today's version can produce different titles and ordering.

### Try the current version

Follow the [setup guide](../../README.md#install-on-windows) first. Run the following command in the project folder once for each [selected model](../../README.md#local-models). The script prints the titles, times, peak memory and median for the synthetic examples. It does not use Outlook.

```powershell
node scripts/evaluate.mjs
```

### Other candidates

[Artificial Analysis](https://artificialanalysis.ai/articles/nanbeige4-3-3b-is-the-highest-scoring-open-weights-model-under-20b-total-parameters) reports a Progress Index score of 281 for Nanbeige4.3-3B, which has 4.17 billion total parameters. Its broad evaluation makes Nanbeige a useful candidate for a task-specific trial.

[Gemma 4 E4B](https://huggingface.co/google/gemma-4-E4B-it) has 8 billion total parameters including its embeddings. We also tried the [4.98 GB Gemma 4 E4B Q4_K_M file](https://huggingface.co/unsloth/gemma-4-E4B-it-GGUF/tree/bfc15c382204943c3a8fff0c750b94ae2364d7a3) on the workshop example with reasoning turned off. All three titles included approximate time phrases, such as “by late afternoon”. Other tests ran concurrently and memory was constrained. We did not include this single trial in the timing table.

[Qwen4-35B-A3B](https://huggingface.co/blog/qwen4) has approximately 56 billion parameters including its per-layer embeddings. Its active parameter count understates the storage required for the full model. We excluded that Qwen4 variant from this 16 GB CPU deployment.
