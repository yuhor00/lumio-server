

import express from "express";
import cors from "cors";

const app = express();

app.use(cors());
app.use(express.json({ limit: "15mb" }));

const PORT = process.env.PORT || 3000;
const MODEL = "@cf/moondream/moondream3.1-9B-A2B";

function getConfig() {
    return {
        token: process.env.CLOUDFLARE_API_TOKEN,
        accountId: process.env.CLOUDFLARE_ACCOUNT_ID
    };
}

function getUrl(accountId, path) {
    return `https://api.cloudflare.com/client/v4/accounts/${accountId}/${path}`;
}

app.get("/", (req, res) => {
    res.send("Lumio server is running!");
});

// Проверка настроек и схемы модели
app.get("/diagnostics", async (req, res) => {
    try {
        const { token, accountId } = getConfig();

        if (!token || !accountId) {
            return res.status(500).json({
                success: false,
                error: "Cloudflare credentials are missing"
            });
        }

        const response = await fetch(
            getUrl(accountId, `ai/models/schema?model=${encodeURIComponent(MODEL)}`),
            {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }
        );

        const text = await response.text();

        console.log("SCHEMA STATUS:", response.status);
        console.log("SCHEMA RESPONSE:", text);

        return res.status(response.ok ? 200 : 502).json({
            status: response.status,
            schema: JSON.parse(text)
        });

    } catch (error) {
        console.error("DIAGNOSTICS ERROR:", error);

        return res.status(500).json({
            error: "Не удалось проверить модель"
        });
    }
});

// Анализ изображения
app.post("/ask", async (req, res) => {
    console.log("\n========== LUMIO REQUEST ==========");

    try {
        const { image, question } = req.body || {};

        if (!image || typeof image !== "string") {
            return res.status(400).json({
                error: "Изображение не получено"
            });
        }

        if (!image.startsWith("data:image/") ||
            !image.includes("base64,")) {
            return res.status(400).json({
                error: "Неверный формат изображения"
            });
        }

        const { token, accountId } = getConfig();

        if (!token || !accountId) {
            return res.status(500).json({
                error: "Cloudflare API не настроен"
            });
        }

        console.log("Изображение получено:", image.length);
        console.log("Модель:", MODEL);
        console.log("Вопрос:", question || "Опиши экран");

        const response = await fetch(
            getUrl(accountId, `ai/run/${MODEL}`),
            {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    task: "query",
                    image: image,
                    question: question ||
                        "Опиши содержимое изображения на русском языке.",
                    reasoning: false,
                    max_tokens: 512,
                    temperature: 0.2
                })
            }
        );

        const responseText = await response.text();

        console.log("CLOUDFLARE STATUS:", response.status);
        console.log("CLOUDFLARE RESPONSE:", responseText);

        let data;

        try {
            data = JSON.parse(responseText);
        } catch {
            return res.status(502).json({
                error: "Cloudflare вернул некорректный JSON"
            });
        }

        if (!response.ok || !data.success) {
            return res.status(502).json({
                error: data.errors?.[0]?.message ||
                    "Ошибка выполнения модели",
                details: data.errors || []
            });
        }

        const result = data.result || {};

        const answer =
            result.answer ||
            result.caption ||
            result.text ||
            result.response;

        if (typeof answer !== "string" || !answer.trim()) {
            console.error("ПУСТОЙ ОТВЕТ МОДЕЛИ:", result);

            return res.status(502).json({
                error: "Cloudflare вернул пустой результат",
                model: MODEL,
                details: result
            });
        }

        console.log("ОТВЕТ:", answer);
        console.log("========== SUCCESS ==========");

        return res.json({
            answer: answer.trim()
        });

    } catch (error) {
        console.error("LUMIO ERROR:", error);

        return res.status(500).json({
            error: "Ошибка сервера Lumio"
        });
    }
});

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Lumio server started on port ${PORT}`);
});
