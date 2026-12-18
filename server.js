
import express from "express";
import cors from "cors";

const app = express();

app.use(cors());
app.use(express.json({ limit: "15mb" }));

const MODEL = "@cf/moondream/moondream3.1-9B-A2B";

app.get("/", (req, res) => {
    res.send("Lumio server is running!");
});

app.post("/ask", async (req, res) => {
    console.log("\n========== LUMIO REQUEST ==========");

    try {
        const { image, question } = req.body || {};

        if (!image) {
            console.log("ОШИБКА: изображение отсутствует");
            return res.status(400).json({
                error: "Изображение не получено"
            });
        }

        console.log("Получен запрос на анализ экрана");
        console.log("Размер изображения:", image.length);
        console.log("Начало изображения:", image.substring(0, 40));
        console.log(
            "Формат data URI:",
            image.startsWith("data:image/")
        );
        console.log(
            "Есть Base64:",
            image.includes("base64,")
        );

        if (!image.startsWith("data:image/") ||
            !image.includes("base64,")) {
            return res.status(400).json({
                error: "Неверный формат изображения"
            });
        }

        const token = process.env.CLOUDFLARE_API_TOKEN;
        const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;

        if (!token || !accountId) {
            console.error("Cloudflare не настроен");

            return res.status(500).json({
                error: "Cloudflare API не настроен"
            });
        }

        console.log("Вопрос:", question || "Описание экрана");
        console.log("Отправляю запрос в Cloudflare...");
        console.log("Модель:", MODEL);

        const response = await fetch(
            `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${MODEL}`,
            {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${token}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    image: image,
                    task: "caption",
                    caption_length: "normal"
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
                    "Ошибка Cloudflare AI"
            });
        }

        console.log(
            "ПОЛНЫЙ RESULT:",
            JSON.stringify(data.result, null, 2)
        );

        const answer =
            data.result?.caption ||
            data.result?.answer ||
            data.result?.text;

        if (!answer) {
            console.error("Модель вернула пустой результат");

            return res.status(502).json({
                error: "Модель не вернула ответ",
                details: data.result || {}
            });
        }

        console.log("Ответ модели:", answer);
        console.log("========== SUCCESS ==========");

        return res.json({ answer });

    } catch (error) {
        console.error("КРИТИЧЕСКАЯ ОШИБКА:", error);

        return res.status(500).json({
            error: "Ошибка сервера Lumio"
        });
    }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Lumio server started on port ${PORT}`);
});
