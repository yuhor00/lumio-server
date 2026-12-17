
import express from "express";
import cors from "cors";

const app = express();

app.use(cors());
app.use(express.json({ limit: "15mb" }));

app.get("/", (req, res) => {
    res.send("Lumio server is running!");
});

app.post("/ask", async (req, res) => {
    try {
        const { image, question } = req.body;

        if (!image) {
            return res.status(400).json({
                error: "Изображение не получено"
            });
        }

        const apiKey = process.env.OPENAI_API_KEY;

        if (!apiKey) {
            return res.status(500).json({
                error: "API key не настроен на сервере"
            });
        }

        const response = await fetch(
            "https://api.openai.com/v1/responses",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${apiKey}`
                },
                body: JSON.stringify({
                    model: "gpt-4.1-mini",
                    input: [{
                        role: "user",
                        content: [
                            {
                                type: "input_text",
                                text: question || "Опиши, что изображено на экране."
                            },
                            {
                                type: "input_image",
                                image_url: image
                            }
                        ]
                    }]
                })
            }
        );

        const data = await response.json();

        if (!response.ok) {
            console.error(data);
            return res.status(500).json({
                error: "Ошибка при обращении к ИИ"
            });
        }

        const answer = (data.output || [])
            .flatMap(item => item.content || [])
            .filter(item => item.type === "output_text")
            .map(item => item.text)
            .join("\n");

        res.json({ answer });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            error: "Ошибка сервера Lumio"
        });
    }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Lumio server started on port ${PORT}`);
});
