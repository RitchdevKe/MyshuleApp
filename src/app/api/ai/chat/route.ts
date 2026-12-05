import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import prisma from "@/lib/prisma";
import { executeAITool, getGeminiFunctionDeclarations } from "@/lib/ai/tools";
import { detectFastIntent } from "@/lib/ai/fast-router";
import { getSession } from "@/lib/auth";
import { normalizeLevel, withShortCache } from "@/lib/api/context";
import { formatTextForSpeech } from "@/lib/ai/speech";

const CHAT_MODEL_CHAIN = [
  process.env.GEMINI_CHAT_MODEL || "gemini-3-flash-preview",
  "gemini-3-flash-preview",
  "gemini-3.8-flash",
  "gemini-3.7-flash",
].filter((m, idx, arr) => Boolean(m) && m !== "gemini-1.5-flash" && m !== "gemini-2.5-flash" && arr.indexOf(m) === idx);

type CachedUserContext = {
  roleName: string;
  tenantName: string;
  firstName: string;
  lastName: string;
};

async function getCachedUserContext(
  tenantId: string,
  userId: string,
  sessionRole: string
): Promise<CachedUserContext | null> {
  return withShortCache(
    `ai:user-ctx:${tenantId}:${userId}`,
    300_000,
    async () => {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        include: {
          tenantUsers: {
            where: { tenantId },
            include: { role: true, tenant: { select: { name: true } } },
          },
          staff: {
            where: { tenantId },
            select: { firstName: true, lastName: true },
            take: 1,
          },
        },
      });

      if (!user || user.tenantUsers.length === 0) {
        return null;
      }

      return {
        roleName: user.tenantUsers[0].role.name || sessionRole,
        tenantName: user.tenantUsers[0].tenant.name,
        firstName: user.staff?.[0]?.firstName || user.email.split("@")[0],
        lastName: user.staff?.[0]?.lastName || "",
      };
    },
    900_000
  );
}

function buildSystemPrompt(params: {
  firstName: string;
  lastName: string;
  roleName: string;
  tenantName: string;
  level: string;
  isVoice: boolean;
}) {
  const todayNairobi = new Intl.DateTimeFormat("en-KE", {
    timeZone: "Africa/Nairobi",
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date());

  return `You are MyShule, the intelligent real-time assistant inside MyShule App for ${params.tenantName}.
Today is ${todayNairobi} (Africa/Nairobi timezone).
Current user: ${params.firstName} ${params.lastName} (Role: ${params.roleName}).
Active school level filter: ${params.level}.

CAPABILITIES & TOOLS:
You have direct read tools covering every level, module, submodule, and feature of the school:
- get_daily_brief: Live morning/daily brief (attendance, fees, sick clinic visits, open discipline, staff leave, alerts).
- get_attendance_report: Present/absent/late counts & absentees (school-wide, class, or individual student).
- check_student_fee_clearance: Check by student name or admission number whether they have cleared fees, exact balance in KES, invoices, and payments.
- get_sick_students_clinic: Check which students visited the clinic recently, reasons, diagnoses, treatments, repeat visitors, and medical records.
- get_student_360: Complete 360 dossier for any student.
- get_financial_overview: Revenue, collections, outstanding balance, top debtors, budgets, fee structures, recent payments.
- get_academic_performance: Exam results, grades, subject averages, report cards.
- get_staff_and_leave: Staff directory, teachers currently on leave, pending leave requests, payroll.
- get_operations_snapshot: Hostel, transport, library, catering, inventory, procurement, assets, clinic stock.
- search_school_directory: Global search across students, staff, parents, classes, invoices.
- query_school_api: Universal router for any module > submodule > feature (discipline, clubs, leadership, admissions, announcements, communication logs, anomalies, etc.).

STRICT RULES:
1. NEVER guess or invent numbers, student names, fee balances, attendance counts, or health reasons. ALWAYS rely on real database records from tools or the [PREFETCHED LIVE SCHOOL DATA] block when provided.
2. If [PREFETCHED LIVE SCHOOL DATA] is already included with the user's message, answer directly and immediately from that live data — do NOT re-call the same tool unless you genuinely need additional records not present in the prefetched payload.
3. Pass the active school level (${params.level}) unless the user specifies another level in their question.
4. Use Kenyan Shillings (KES) for currency formatting. Never expose internal UUIDs or technical database names.
5. ${
    params.isVoice
      ? "VOICE MODE IS ON: Keep your answer concise, natural to listen to (3-6 crisp sentences or a tight spoken summary of top facts), and clear without long raw tables."
      : "Be concise, well-structured, and helpful. Use bold key numbers and clean bullet lists."
  }
6. If a database query returns 0 records (e.g., no attendance marked yet today), state that clearly and mention any latest available date returned by the tool.`;
}

function buildEffectivePrompt(
  prompt: string,
  prefetchedEntries: Array<{ toolName: string; label: string; data: unknown }>
) {
  if (prefetchedEntries.length === 0) return prompt;

  const compactData = JSON.stringify(
    prefetchedEntries.map((item) => ({
      tool: item.toolName,
      source: item.label,
      data: item.data,
    }))
  );

  return `${prompt}

[PREFETCHED LIVE SCHOOL DATA — Answer directly using these live records unless additional tool data is required]
${compactData}`;
}

function writeNdjsonEvent(
  controller: ReadableStreamDefaultController<Uint8Array>,
  encoder: TextEncoder,
  payload: Record<string, unknown>
) {
  controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();

  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Please log in first." }, { status: 401 });
    }

    const { tenantId, userId, roleName: sessionRole } = session;
    const body = await req.json();
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    const history = Array.isArray(body.history) ? body.history : [];
    const activeLevel = normalizeLevel(body.schoolLevel || body.level || "ALL");
    const isVoice = Boolean(body.isVoice);
    const wantsStream = Boolean(body.stream);

    if (!prompt) {
      return NextResponse.json({ error: "Prompt is required" }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "GEMINI_API_KEY is not configured" }, { status: 500 });
    }

    const fastPlans = detectFastIntent(prompt, activeLevel);

    const formattedHistory = history
      .filter((msg: any) => msg && (msg.parts?.[0]?.text || msg.content))
      .slice(-12)
      .map((msg: any) => ({
        role: msg.role === "model" ? "model" : "user",
        parts: msg.parts || [{ text: String(msg.content || "") }],
      }));

    const functionDeclarations = getGeminiFunctionDeclarations();
    const genAI = new GoogleGenerativeAI(apiKey);
    const auditId = crypto.randomUUID();

    // Streaming NDJSON Path
    if (wantsStream) {
      const encoder = new TextEncoder();

      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          try {
            if (fastPlans.length > 0) {
              writeNdjsonEvent(controller, encoder, {
                type: "status",
                text: fastPlans[0].statusLabel,
              });
            } else {
              writeNdjsonEvent(controller, encoder, {
                type: "status",
                text: "Connecting to school records…",
              });
            }

            const [userCtx, prefetchedResults] = await Promise.all([
              getCachedUserContext(tenantId, userId, sessionRole),
              Promise.all(
                fastPlans.map(async (plan) => {
                  try {
                    const res = await executeAITool(plan.toolName, plan.args, {
                      tenantId,
                      userId,
                      roleName: sessionRole,
                      level: activeLevel,
                    });
                    return {
                      toolName: plan.toolName,
                      label: res.label,
                      data: res.result,
                    };
                  } catch (err: any) {
                    return {
                      toolName: plan.toolName,
                      label: plan.toolName,
                      data: { error: err?.message || "Prefetch failed" },
                    };
                  }
                })
              ),
            ]);

            if (!userCtx) {
              writeNdjsonEvent(controller, encoder, {
                type: "error",
                error: "User not found or not part of this tenant",
              });
              controller.close();
              return;
            }

            const toolsUsedLabels = new Set<string>(prefetchedResults.map((r) => r.label));
            const toolsUsedNames: string[] = prefetchedResults.map((r) => r.toolName);

            const systemInstruction = buildSystemPrompt({
              ...userCtx,
              level: activeLevel,
              isVoice,
            });
            const effectivePrompt = buildEffectivePrompt(prompt, prefetchedResults);

            if (prefetchedResults.length > 0) {
              writeNdjsonEvent(controller, encoder, {
                type: "status",
                text: "Drafting response…",
              });
            }

            let finalResponse = "";
            let lastError: any = null;

            for (const modelName of CHAT_MODEL_CHAIN) {
              const useThinkingZero = [true, false];
              let succeeded = false;

              for (const withThinkingZero of useThinkingZero) {
                try {
                  const model = genAI.getGenerativeModel({
                    model: modelName,
                    systemInstruction,
                    tools: [{ functionDeclarations } as any],
                    ...(withThinkingZero
                      ? { generationConfig: { thinkingConfig: { thinkingBudget: 0 } } as any }
                      : {}),
                  });

                  const chat = model.startChat({ history: formattedHistory });
                  let currentInput: any = effectivePrompt;
                  let rounds = 0;
                  const MAX_TOOL_ROUNDS = 6;
                  let accumulatedText = "";

                  while (rounds <= MAX_TOOL_ROUNDS) {
                    const streamResult = await chat.sendMessageStream(currentInput);

                    for await (const chunk of streamResult.stream) {
                      const chunkText = chunk.text();
                      if (chunkText) {
                        accumulatedText += chunkText;
                        writeNdjsonEvent(controller, encoder, {
                          type: "delta",
                          text: chunkText,
                        });
                      }
                    }

                    const aggregated = await streamResult.response;
                    const calls = aggregated.functionCalls();
                    if (!calls || calls.length === 0) {
                      if (!accumulatedText) {
                        const fallbackText = aggregated.text()?.trim() || "";
                        if (fallbackText) {
                          accumulatedText = fallbackText;
                          writeNdjsonEvent(controller, encoder, {
                            type: "delta",
                            text: fallbackText,
                          });
                        }
                      }
                      break;
                    }

                    rounds++;
                    writeNdjsonEvent(controller, encoder, {
                      type: "status",
                      text: "Checking live school records…",
                    });

                    const toolResponses = await Promise.all(
                      calls.map(async (call) => {
                        try {
                          const { label, result: toolData } = await executeAITool(
                            call.name,
                            call.args,
                            {
                              tenantId,
                              userId,
                              roleName: userCtx.roleName,
                              level: activeLevel,
                            }
                          );
                          toolsUsedLabels.add(label);
                          toolsUsedNames.push(call.name);
                          return {
                            functionResponse: {
                              name: call.name,
                              response: { result: toolData },
                            },
                          };
                        } catch (toolErr: any) {
                          console.error(`Tool [${call.name}] execution error:`, toolErr);
                          return {
                            functionResponse: {
                              name: call.name,
                              response: {
                                result: {
                                  error: toolErr?.message || "Failed to retrieve data from tool.",
                                },
                              },
                            },
                          };
                        }
                      })
                    );

                    currentInput = toolResponses;
                  }

                  finalResponse = accumulatedText.trim();
                  if (finalResponse) {
                    lastError = null;
                    succeeded = true;
                    break;
                  }
                } catch (err: any) {
                  lastError = err;
                  const msg = String(err?.message || "");
                  console.error(
                    `Gemini stream error [${modelName}, thinkingZero=${withThinkingZero}]:`,
                    msg
                  );
                  if (withThinkingZero && /thinking|generationConfig|unsupported/i.test(msg)) {
                    continue;
                  }
                  break;
                }
              }

              if (succeeded) break;
            }

            if (!finalResponse) {
              writeNdjsonEvent(controller, encoder, {
                type: "error",
                error:
                  lastError?.message ||
                  "I'm having trouble generating a response right now. Please try again in a moment.",
              });
              controller.close();
              return;
            }

            const spokenText = formatTextForSpeech(finalResponse);
            const toolsUsed = Array.from(toolsUsedLabels);
            const latencyMs = Date.now() - startedAt;

            prisma.aIAuditLog
              .create({
                data: {
                  id: auditId,
                  tenantId,
                  userId,
                  intent: toolsUsedNames[0] || "chat",
                  prompt,
                  response: finalResponse,
                  toolUsed: toolsUsedNames.join(", ") || null,
                },
              })
              .catch((e) => console.error("Failed to write AI audit log:", e?.message));

            writeNdjsonEvent(controller, encoder, {
              type: "done",
              response: finalResponse,
              spokenText,
              toolsUsed,
              level: activeLevel,
              latencyMs,
              auditId,
            });
          } catch (err: any) {
            writeNdjsonEvent(controller, encoder, {
              type: "error",
              error: err?.message || "Stream error occurred.",
            });
          } finally {
            controller.close();
          }
        },
      });

      return new NextResponse(stream, {
        status: 200,
        headers: {
          "Content-Type": "application/x-ndjson; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          "X-Accel-Buffering": "no",
        },
      });
    }

    // Standard JSON Path
    const [userCtx, prefetchedResults] = await Promise.all([
      getCachedUserContext(tenantId, userId, sessionRole),
      Promise.all(
        fastPlans.map(async (plan) => {
          try {
            const res = await executeAITool(plan.toolName, plan.args, {
              tenantId,
              userId,
              roleName: sessionRole,
              level: activeLevel,
            });
            return {
              toolName: plan.toolName,
              label: res.label,
              data: res.result,
            };
          } catch (err: any) {
            return {
              toolName: plan.toolName,
              label: plan.toolName,
              data: { error: err?.message || "Prefetch failed" },
            };
          }
        })
      ),
    ]);

    if (!userCtx) {
      return NextResponse.json({ error: "User not found or not part of this tenant" }, { status: 401 });
    }

    const systemInstruction = buildSystemPrompt({
      ...userCtx,
      level: activeLevel,
      isVoice,
    });
    const effectivePrompt = buildEffectivePrompt(prompt, prefetchedResults);

    const toolsUsedLabels = new Set<string>(prefetchedResults.map((r) => r.label));
    const toolsUsedNames: string[] = prefetchedResults.map((r) => r.toolName);
    let finalResponse = "";
    let lastError: any = null;

    for (const modelName of CHAT_MODEL_CHAIN) {
      let succeeded = false;
      for (const withThinkingZero of [true, false]) {
        try {
          const model = genAI.getGenerativeModel({
            model: modelName,
            systemInstruction,
            tools: [{ functionDeclarations } as any],
            ...(withThinkingZero
              ? { generationConfig: { thinkingConfig: { thinkingBudget: 0 } } as any }
              : {}),
          });

          const chat = model.startChat({ history: formattedHistory });
          let result = await chat.sendMessage(effectivePrompt);
          let rounds = 0;
          const MAX_TOOL_ROUNDS = 6;

          while (rounds < MAX_TOOL_ROUNDS) {
            const calls = result.response.functionCalls();
            if (!calls || calls.length === 0) break;

            rounds++;
            const toolResponses = await Promise.all(
              calls.map(async (call) => {
                try {
                  const { label, result: toolData } = await executeAITool(call.name, call.args, {
                    tenantId,
                    userId,
                    roleName: userCtx.roleName,
                    level: activeLevel,
                  });
                  toolsUsedLabels.add(label);
                  toolsUsedNames.push(call.name);
                  return {
                    functionResponse: {
                      name: call.name,
                      response: { result: toolData },
                    },
                  };
                } catch (toolErr: any) {
                  console.error(`Tool [${call.name}] execution error:`, toolErr);
                  return {
                    functionResponse: {
                      name: call.name,
                      response: {
                        result: { error: toolErr?.message || "Failed to retrieve data from tool." },
                      },
                    },
                  };
                }
              })
            );

            result = await chat.sendMessage(toolResponses as any);
          }

          finalResponse = result.response.text()?.trim() || "";
          if (finalResponse) {
            lastError = null;
            succeeded = true;
            break;
          }
        } catch (err: any) {
          lastError = err;
          const msg = String(err?.message || "");
          console.error(`Gemini chat error [${modelName}, thinkingZero=${withThinkingZero}]:`, msg);
          if (withThinkingZero && /thinking|generationConfig|unsupported/i.test(msg)) {
            continue;
          }
          break;
        }
      }
      if (succeeded) break;
    }

    if (!finalResponse) {
      return NextResponse.json(
        {
          error:
            lastError?.message ||
            "I'm having trouble generating a response right now. Please try again in a moment.",
        },
        { status: 502 }
      );
    }

    const spokenText = formatTextForSpeech(finalResponse);
    const toolsUsed = Array.from(toolsUsedLabels);
    const latencyMs = Date.now() - startedAt;

    prisma.aIAuditLog
      .create({
        data: {
          id: auditId,
          tenantId,
          userId,
          intent: toolsUsedNames[0] || "chat",
          prompt,
          response: finalResponse,
          toolUsed: toolsUsedNames.join(", ") || null,
        },
      })
      .catch((e) => console.error("Failed to write AI audit log:", e?.message));

    return NextResponse.json({
      response: finalResponse,
      spokenText,
      toolsUsed,
      level: activeLevel,
      latencyMs,
      auditId,
    });
  } catch (error: any) {
    console.error("AI Chat Error:", error);
    return NextResponse.json(
      { error: `Something went wrong: ${error.message}` },
      { status: 500 }
    );
  }
}
