# Nebius Token Factory — notes

Sources: https://docs.tokenfactory.nebius.com/quickstart and https://nebius.com/models/nvidia/Nemotron-3.5-Super-VL (read 2026-12-28).

- OpenAI-compatible API. Base URL: `https://api.tokenfactory.nebius.com/v1/`. Chat: `POST /chat/completions` with `Authorization: Bearer $NEBIUS_API_KEY`.
- `GET /v1/models` requires a key (returns 401 "token is not present" without one).
- Key: create an account at https://tokenfactory.nebius.com (Google or GitHub sign-in), then create an API key.
- Quickstart example model: `deepseek-ai/DeepSeek-R1-0528`.
- NVIDIA Nemotron 3.5 Super VL: model id `nvidia/Nemotron-3.5-Super-VL`; multimodal (text, image, video in; text out); 121B parameters; 1M context; tool calling, reasoning, structured output, streaming; open license OpenMDW-1.1; public endpoint $0.30 per 1M input tokens, $0.90 per 1M output tokens.
