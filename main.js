import express from "express";
import cors from 'cors'
import 'dotenv/config.js'
import { execFile, spawn } from 'child_process'
import path from 'path'
import fs from 'fs'
import { randomUUID } from "crypto";


const app = express()

const DOWNLOAD_DIR = path.resolve("downloads");
if (!fs.existsSync(DOWNLOAD_DIR)) {
   fs.mkdirSync(DOWNLOAD_DIR)
}

app.use('/downloads', express.static(DOWNLOAD_DIR));
app.use(express.json())
app.use(cors())

app.use(express.urlencoded({ extended: true }));
app.use(express.static("public"));

const downloads = new Map();


app.post('/download', (req, res) => {
   const { url, start, end } = req.body;

   if (!url.includes('https://www.twitch.tv/videos')) {
      return res.status(400).send('Не верно указанный URL')
   }

   const id = randomUUID()
   const outputFile = path.join(DOWNLOAD_DIR, `${id}.mp4`)

   downloads.set(id, { progress: 0, status: "downloading", ETA: 0 });


   function hmsToSeconds(time) {
      const parts = time.split(':').map(Number);

      if (parts.length === 2) {
         const [m, s] = parts;
         return m * 60 + s;
      }

      if (parts.length === 3) {
         const [h, m, s] = parts;
         return h * 3600 + m * 60 + s;
      }

      return 0;
   }

   const startSeconds = hmsToSeconds(start);
   const endSeconds = hmsToSeconds(end);

   const clipDuration = Math.max(1, endSeconds - startSeconds);

   const ytdlp = spawn('yt-dlp', [
      '--newline',
      '--progress',
      '--no-warnings',
      '--download-sections',
      `*${start}-${end}`,
      '-f', 'b[ext=mp4]',
      '-o', outputFile,
      url
   ]);

   // ytdlp.stderr.on('data', (data) => {
   //    const line = data.toString();
   //    console.log('data', data);
   //    console.log('line', line);

   //    const match = line.match(/(\d+(?:\.\d+)?)%/)
   //    console.log('match', match);

   //    if (match) {
   //       downloads.get(id).progress = Number(match[1])
   //    }
   // })

   ytdlp.stderr.on('data', (data) => {
      const line = data.toString();

      const match = line.match(/time=(\d+:\d+:\d+\.\d+)/);
      const speedMatch = line.match(/speed=([\d.]+)x/);

      if (!match || !speedMatch) return;
      
      const currentTime = hmsToSeconds(match[1]);
      console.log('speedMatch', speedMatch, !match && !speedMatch);
      const currentSpeed = Number(speedMatch[1]) || 1;
      
      const ETA = (clipDuration - currentTime) / currentSpeed
      
      let progress = (currentTime / clipDuration) * 100;
      progress = Math.min(100, progress);
      
      const prev = downloads.get(id).progress;
      downloads.get(id).progress = Math.max(prev, Number(progress.toFixed(1)));
      downloads.get(id).ETA = Math.max(0, Number(ETA.toFixed(1)))
   });



   ytdlp.on("close", () => {
      downloads.get(id).progress = 100;
      downloads.get(id).status = "ready";
   });

   res.json({ id })
})

app.post('/info', (req, res) => {
   const { url } = req.body

   execFile(
      "yt-dlp",
      ["--dump-json", "--skip-download", url],
      (error, stdout) => {
         if (error) {
            return res.status(500).json({ error: "yt-dlp error" });
         }

         const info = JSON.parse(stdout);
         const fullDuration = info.duration;

         // const clipDuration =
         //    start !== undefined && end !== undefined
         //       ? Math.max(0, end - start)
         //       : fullDuration;

         res.json({
            fullDuration,
            // clipDuration,
            title: info.title,
         });
      }
   );
})

app.get('/progress/:id', (req, res) => {
   const data = downloads.get(req.params.id);
   console.log(data);
   if (!data) return res.sendStatus(404);

   res.json(data)
})

app.get('/file/:id', (req, res) => {
   const outputFile = path.join(DOWNLOAD_DIR, `${req.params.id}.mp4`)

   res.download(outputFile, 'clip.mp4', () => {
      fs.unlink(outputFile, () => { })
   })
})

app.get('/test', (req, res) => {
   res.json({test: 'test'})
})

app.listen(process.env.PORT || 3000, () => {
   console.log(`Сервер запущен на порту: ${process.env.PORT}`);
})