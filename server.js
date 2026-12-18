
import express from "express";
import cors from "cors";

const app = express();

app.use(cors());
app.use(express.json({ limit: "15mb" }));

const PORT = process.env.PORT || 3000;
const MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";

app.get("/", (req, res) => {
    res.send("Lumio server is running with Llama Vision!");
});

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

        const token = process.env.CLOUDFLARE_API_TOKEN;
        const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;

        if (!token || !accountId) {
            return res.status(500).json({
                error: "Cloudflare API не настроен"
            });
        }

        const userQuestion =
            question ||
            "Проанализируй изображение экрана и объясни, что на нём происходит. Отвечай на русском языке.";

        console.log("Получен снимок экрана");
        console.log("Размер изображения:", image.length);
        console.log("Модель:", MODEL);
        console.log("Вопрос:", userQuestion);
        console.log("Отправляю запрос в Cloudflare...");

        const response = await fetch(
            `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${MODEL}`,
            {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${token}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    messages: [
                        {
                            role: "system",
                            content: "Ты Lumio — полезный ИИ-помощник. Анализируй изображения экрана, объясняй увиденное и отвечай на русском языке. Пиши понятно и по существу."
                        },
                        {
                            role: "user",
                            content: userQuestion
                        }
                    ],
                    image: image,
                    max_tokens: 512,
                    temperature: 0.2
                })
            }
        );

        const responseText = await response.text();

        console.log("Статус Cloudflare:", response.status);
        console.log("Ответ Cloudflare:", responseText);

        let data;

        try {
            data = JSON.parse(responseText);
        } catch {
            return res.status(502).json({
                error: "Cloudflare вернул некорректный JSON"
            });
        }

        if (!response.ok || !data.success) {
            console.error("Ошибка Cloudflare:", data.errors);

            return res.status(502).json({
                error:
                    data.errors?.[0]?.message ||
                    "Ошибка выполнения Llama",
                details: data.errors || []
            });
        }

        const result = data.result || {};

        const answer =
            typeof result === "string"
                ? result
                : result.response ||
                  result.answer ||
                  result.text ||
                  result.output;

        if (typeof answer !== "string" || !answer.trim()) {
            console.error(
                "Модель вернула неожиданный результат:",
                JSON.stringify(result)
            );

            return res.status(502).json({
                error: "Llama не вернула текстовый ответ",
                details: result
            });
        }

        console.log("Ответ Llama:", answer);
        console.log("========== SUCCESS ==========");

        return res.json({
            answer: answer.trim()
        });

    } catch (error) {
        console.error("ОШИБКА LUMIO:", error);

        return res.status(500).json({
            error: "Ошибка сервера Lumio"
        });
    }
});

app.listen(PORT, "0.0.0.0", () => {
    console.log(
        `Lumio Llama Vision server started on port ${PORT}`
    );
});
