

import express from "express";
import cors from "cors"; 

const app = express();

app.use(cors());
app.use(express.json({ limit: "15mb" }));

app.get("/", (req, res) => {
    res.send("Lumio server is running with Cloudflare AI!");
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

        const imageBase64 = image.replace(
            /^data:image\/\w+;base64,/,
            ""
        );

        const response = await fetch(
            `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/meta/llama-3.2-11b-vision-instruct`,
            {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${token}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    prompt: question || "Проанализируй изображение экрана и объясни, что на нём происходит. Отвечай на русском языке.",
                    image: imageBase64
                })
            }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
            console.error("Cloudflare error:", data);

            return res.status(502).json({
                error: data.errors?.[0]?.message || "Ошибка Cloudflare AI"
            });
        }

        const answer =
            data.result?.description ||
            data.result?.response ||
            data.result?.output ||
            "ИИ не вернул ответ.";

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
    console.log(`Lumio Cloudflare server started on port ${PORT}`);
});
