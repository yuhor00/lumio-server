

import express from "express";
import cors from "cors";

const app = express();

app.use(cors());
app.use(express.json({ limit: "15mb" }));

const MODEL = "@cf/moondream/moondream3.1-9B-A2B";

app.get("/", (req, res) => {
    res.send("Lumio server is running with Moondream AI!");
});

app.post("/ask", async (req, res) => {
    try {
        const { image, question } = req.body;

        if (!image) {
            return res.status(400).json({
                error: "Изображение не получено"
            });
        }

        const token = process.env.CLOUDFLARE_API_TOKEN;
        const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;

        if (!token || !accountId) {
            return res.status(500).json({
                error: "Cloudflare API не настроен"
            });
        }

        const response = await fetch(
            `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${MODEL}`,
            {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${token}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    task: "query",
                    image: image,
                    question: question || "Опиши изображение экрана. Отвечай на русском языке.",
                    reasoning: false,
                    max_tokens: 512
                })
            }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
            console.error("Cloudflare error:", data);

            return res.status(502).json({
                error: data.errors?.[0]?.message ||
                    "Ошибка Cloudflare AI"
            });
        }

        const answer = data.result?.answer;

        if (!answer) {
            return res.status(502).json({
                error: "Модель не вернула ответ"
            });
        }

        return res.json({ answer });

    } catch (error) {
        console.error("Lumio error:", error);

        return res.status(500).json({
            error: "Ошибка сервера Lumio"
        });
    }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Lumio Moondream server started on port ${PORT}`);
});

