package com.mywav.awards2026.ui.components

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import androidx.core.content.FileProvider
import com.mywav.awards2026.R
import com.mywav.awards2026.data.model.Category
import com.mywav.awards2026.data.model.CategoryTier
import com.mywav.awards2026.data.model.DailyBallot
import com.mywav.awards2026.data.model.OfficialNominee
import com.mywav.awards2026.data.model.SessionState
import java.io.File
import java.io.FileOutputStream

object ReceiptShareHelper {
    /**
     * Renders a crisp VIP Official Ballot Pass PNG into cache/receipts and opens
     * the Android share sheet so users can share directly to Discord.
     */
    fun shareReceiptPng(
        context: Context,
        ballot: DailyBallot,
        session: SessionState,
        categories: List<Category>,
        approvedNominees: Map<Int, List<OfficialNominee>>,
        picks: Map<Int, String>,
    ) {
        val daesangCats = categories.filter { it.tier == CategoryTier.TIER_3 }
        val nomineesById = approvedNominees.values.flatten().associateBy { it.id }

        val width = 1080
        val height = 1440
        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)

        // Obsidian background
        canvas.drawColor(Color.parseColor("#09090E"))

        // Card container
        val cardRect = RectF(48f, 56f, width - 48f, height - 56f)
        val cardPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#10101A")
        }
        canvas.drawRoundRect(cardRect, 40f, 40f, cardPaint)

        val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = 3f
            shader = LinearGradient(
                0f, 0f, width.toFloat(), height.toFloat(),
                Color.parseColor("#F5DF96"),
                Color.parseColor("#AA8A24"),
                Shader.TileMode.CLAMP,
            )
        }
        canvas.drawRoundRect(cardRect, 40f, 40f, borderPaint)

        // Brand crest icon
        runCatching {
            val icon = BitmapFactory.decodeResource(context.resources, R.drawable.mywav_icon)
            if (icon != null) {
                val dest = RectF(96f, 108f, 196f, 208f)
                canvas.drawBitmap(icon, null, dest, Paint(Paint.ANTI_ALIAS_FLAG))
            }
        }

        val goldTitlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#F5DF96")
            textSize = 46f
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
        }
        canvas.drawText("MYWAV AWARDS 2026", 224f, 152f, goldTitlePaint)

        val subtitlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#94A3B8")
            textSize = 24f
            letterSpacing = 0.14f
        }
        canvas.drawText("VIP OFFICIAL BALLOT PASS", 224f, 194f, subtitlePaint)

        // Divider
        val linePaint = Paint().apply {
            color = Color.parseColor("#33D4AF37")
            strokeWidth = 2f
        }
        canvas.drawLine(96f, 240f, width - 96f, 240f, linePaint)

        // Voter summary box
        val voterBox = RectF(96f, 272f, width - 96f, 412f)
        canvas.drawRoundRect(
            voterBox,
            24f,
            24f,
            Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#171726") },
        )

        val whiteBold = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            textSize = 36f
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
        }
        canvas.drawText(session.displayName.take(26), 132f, 330f, whiteBold)

        val mutedPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#94A3B8")
            textSize = 24f
        }
        canvas.drawText("@${session.username} · MYT Date: ${ballot.voteDate}", 132f, 376f, mutedPaint)

        val badgePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#34D399")
            textSize = 24f
            typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            textAlign = Paint.Align.RIGHT
        }
        canvas.drawText("${ballot.categoriesVoted}/24 VOTED", width - 132f, 355f, badgePaint)

        // Tier 3 Daesang section header
        val sectionPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#D4AF37")
            textSize = 26f
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            letterSpacing = 0.08f
        }
        canvas.drawText("TIER 3 · 7 DAESANG PICKS", 96f, 476f, sectionPaint)

        var y = 524f
        val rowBgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#13131F")
        }
        val catNamePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#94A3B8")
            textSize = 24f
        }
        val pickPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#F5DF96")
            textSize = 26f
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            textAlign = Paint.Align.RIGHT
        }

        daesangCats.forEach { cat ->
            val rect = RectF(96f, y, width - 96f, y + 86f)
            canvas.drawRoundRect(rect, 18f, 18f, rowBgPaint)
            val shortCat = cat.name
                .replace("MYWAV: ", "")
                .replace("MYWAV ", "")
                .take(28)
            canvas.drawText(shortCat, 128f, y + 52f, catNamePaint)

            val nomName = picks[cat.id]?.let { nomineesById[it]?.displayName } ?: "— Skipped —"
            canvas.drawText(nomName.take(24), width - 128f, y + 52f, pickPaint)
            y += 102f
        }

        // Footer
        canvas.drawLine(96f, height - 168f, width - 96f, height - 168f, linePaint)
        val footerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#94A3B8")
            textSize = 22f
            typeface = Typeface.MONOSPACE
        }
        canvas.drawText("MALAYSIAN WAV COMMUNITY · UTC+8", 96f, height - 114f, footerPaint)

        val serialPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#D4AF37")
            textSize = 22f
            typeface = Typeface.MONOSPACE
            textAlign = Paint.Align.RIGHT
        }
        canvas.drawText(ballot.receiptCode, width - 96f, height - 114f, serialPaint)

        // Save to FileProvider cache dir
        val outDir = File(context.cacheDir, "receipts").apply { mkdirs() }
        val outFile = File(outDir, "MYWAV-2026-Receipt-${ballot.voteDate}.png")
        FileOutputStream(outFile).use { stream ->
            bitmap.compress(Bitmap.CompressFormat.PNG, 100, stream)
        }
        bitmap.recycle()

        val uri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            outFile,
        )

        val shareIntent = Intent(Intent.ACTION_SEND).apply {
            type = "image/png"
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(
                Intent.EXTRA_TEXT,
                "MYWAV Awards 2026 Official Ballot Cast! (${ballot.receiptCode}) — Malaysian WAV Community",
            )
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(shareIntent, "Share Official Ballot Receipt"))
    }
}
