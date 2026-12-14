import { serve } from "https://deno.land/std@0.168.0/http/server.ts"

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY")

function escapeHtml(raw: unknown): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

serve(async (req) => {
  try {
    const {
      email,
      recipientName,
      senderName,
      amount,
      code,
      message,
      redeemUrl,
    } = await req.json()

    const targetEmail = typeof email === "string" ? email.trim() : ""
    const cardCode = typeof code === "string" ? code.trim() : ""
    const numAmount = Number(amount)

    if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail) || !cardCode || !Number.isFinite(numAmount) || numAmount <= 0) {
      return new Response(JSON.stringify({ error: "Missing required fields" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      })
    }

    const formattedAmount = `₹${Math.round(numAmount).toLocaleString("en-IN")}`
    const safeRecipient = typeof recipientName === "string" ? escapeHtml(recipientName.trim()) : ""
    const safeSender = typeof senderName === "string" ? escapeHtml(senderName.trim()) : ""
    const safeMessage = typeof message === "string" ? escapeHtml(message.trim()) : ""
    const safeCode = escapeHtml(cardCode)
    const targetUrl =
      typeof redeemUrl === "string" && redeemUrl.startsWith("https://")
        ? redeemUrl
        : "https://themakeupstorewangkhei.com/checkout"
    const walletClaimUrl = `https://themakeupstorewangkhei.com/wallet?claim=${encodeURIComponent(cardCode)}`

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Your Gift Card from The Makeup Store Wangkhei</title>
</head>
<body style="margin:0;padding:0;background-color:#f6f2ed;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color:#f6f2ed;padding:36px 16px;">
    <tr>
      <td align="center">
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width:500px;background-color:#ffffff;border:1px solid #eadfd9;border-radius:24px;overflow:hidden;">
          <tr>
            <td style="padding:30px 30px 18px 30px;text-align:center;">
              <p style="margin:0;font-size:10px;font-weight:700;letter-spacing:3.5px;text-transform:uppercase;color:#b4687d;">The Makeup Store · Wangkhei</p>
              <h1 style="margin:10px 0 0 0;font-size:24px;font-weight:800;line-height:1.25;letter-spacing:-0.02em;color:#0f172a;">
                ${safeRecipient ? `A beauty gift for ${safeRecipient}` : "You received a gift card"}
              </h1>
              ${safeSender ? `<p style="margin:6px 0 0 0;font-size:13px;color:#64748b;">Sent with love by <strong style="color:#334155;">${safeSender}</strong></p>` : ""}
            </td>
          </tr>

          <tr>
            <td style="padding:6px 26px 24px 26px;">
              <!-- Luxury Rose-Champagne Foil Card -->
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color:#fdf6f2;background-image:linear-gradient(135deg,#ffffff 0%,#fdf7f2 38%,#fcebf1 74%,#f7dce6 100%);border:1px solid #e7c9d3;border-radius:18px;overflow:hidden;">
                <tr>
                  <td style="height:4px;background-color:#fc2779;background-image:linear-gradient(90deg,#e3b7a4 0%,#fc2779 50%,#e3b7a4 100%);font-size:0;line-height:0;">&nbsp;</td>
                </tr>
                <tr>
                  <td style="padding:10px;">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="border:1px solid #e9cbc2;border-radius:12px;">
                      <tr>
                        <td style="padding:20px 20px 18px 20px;">
                          <table width="100%" border="0" cellspacing="0" cellpadding="0">
                            <tr>
                              <td style="vertical-align:top;">
                                <p style="margin:0;font-size:14px;font-weight:900;letter-spacing:1.2px;color:#0f172a;">THE MAKEUP STORE</p>
                                <p style="margin:4px 0 0 0;font-size:9px;font-weight:700;letter-spacing:2.5px;text-transform:uppercase;color:#b4687d;">Privilege E-Card</p>
                              </td>
                              <td align="right" style="vertical-align:top;">
                                <span style="display:inline-block;width:34px;height:34px;line-height:34px;text-align:center;background-color:#fc2779;color:#ffffff;font-weight:800;font-size:15px;border-radius:10px;border:2px solid #e8c5b5;">M</span>
                              </td>
                            </tr>
                          </table>

                          <p style="margin:24px 0 0 0;font-size:10px;font-weight:700;letter-spacing:2.2px;text-transform:uppercase;color:#9b766f;">Gift Value</p>
                          <p style="margin:4px 0 0 0;font-size:38px;font-weight:900;line-height:1.05;letter-spacing:-0.02em;color:#0f172a;">${formattedAmount}</p>

                          ${safeMessage ? `<table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-top:16px;"><tr><td style="border-left:2px solid #fc2779;padding-left:10px;font-size:13px;font-style:italic;line-height:1.5;color:#475569;">&ldquo;${safeMessage}&rdquo;</td></tr></table>` : ""}
                        </td>
                      </tr>
                      <tr>
                        <td style="background-color:#ffffff;border-top:1px solid #e8cad5;padding:12px 20px;border-bottom-left-radius:11px;border-bottom-right-radius:11px;">
                          <table width="100%" border="0" cellspacing="0" cellpadding="0">
                            <tr>
                              <td style="font-size:11px;font-weight:600;color:#64748b;vertical-align:middle;">Valid across all brands</td>
                              <td align="right" style="vertical-align:middle;">
                                <span style="display:inline-block;background-color:#fff9fb;border:1px solid #e5c4d0;border-radius:6px;padding:4px 10px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:12px;font-weight:700;letter-spacing:1px;color:#0f172a;">${safeCode}</span>
                              </td>
                            </tr>
                          </table>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td align="center" style="padding:0 30px 28px 30px;">
              <a href="${walletClaimUrl}" target="_blank" style="display:block;width:100%;box-sizing:border-box;background-color:#fc2779;color:#ffffff;text-decoration:none;font-size:13px;font-weight:700;letter-spacing:0.4px;padding:14px 20px;border-radius:12px;text-align:center;">
                Add to M Wallet
              </a>
              <a href="${targetUrl}" target="_blank" style="display:block;width:100%;box-sizing:border-box;margin-top:10px;background-color:#fcfbf9;border:1px solid #e7e1da;color:#0f172a;text-decoration:none;font-size:12px;font-weight:700;padding:12px 20px;border-radius:12px;text-align:center;">
                Or Shop &amp; Apply at Checkout
              </a>
              <p style="margin:14px 0 0 0;font-size:12px;line-height:1.55;color:#64748b;">
                Tap <strong>Add to M Wallet</strong> to credit ${formattedAmount} to your account in one tap, or paste <strong style="color:#0f172a;">${safeCode}</strong> at checkout.
              </p>
            </td>
          </tr>

          <tr>
            <td align="center" style="padding:16px 30px;background-color:#fcfbf9;border-top:1px solid #eadfd9;">
              <p style="margin:0;font-size:11px;color:#94a3b8;">
                Michael Plaza 1st Floor, Wangkhei Angom Leikai, Imphal
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: "The Makeup Store <no-reply@themakeupstorewangkhei.com>",
        to: [targetEmail],
        subject: `You received a ${formattedAmount} Gift Card from The Makeup Store`,
        html,
      }),
    })

    if (!res.ok) {
      const errorText = await res.text()
      return new Response(JSON.stringify({ error: errorText }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      })
    }

    const data = await res.json()
    return new Response(JSON.stringify({ success: true, data }), {
      headers: { "Content-Type": "application/json" },
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    })
  }
})
