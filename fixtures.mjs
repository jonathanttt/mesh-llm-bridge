// Invented endpoint IDs. Truncated labels must never be used in headers.
export const modelName = "lab/tiny@demo#q4";
export const offers = ["aa", "bb", "cc"].map((prefix, i) => ({
  provider_id: prefix.repeat(32),
  workload_class: "causal_generation",
  available: i !== 2,
  ...(i === 1 ? { requires: [{ channel: "demo" }] } : {}),
}));
export const entry = { id: modelName, kind: "llm", providers: offers };
export function fixtureReply(scenario) {
  return {
    status: scenario === "gone" ? 409 : 200,
    servedBy:
      scenario === "missing" ? null : offers[scenario === "wrong" ? 1 : 0].provider_id,
    body:
      scenario === "gone"
        ? { error: { message: "unavailable" } }
        : {
            choices:
              scenario === "empty"
                ? []
                : [
                    {
                      message: {
                        role: "assistant",
                        content: "Hello from the local fixture!",
                      },
                    },
                  ],
          },
  };
}
