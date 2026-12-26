const nodemailer = require('nodemailer');

let cachedTestAccount = null;

const hasRealEmailConfig = () => {
  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_PASS;
  return (
    user &&
    pass &&
    user !== 'your_gmail@gmail.com' &&
    pass !== 'your_gmail_app_password'
  );
};

const printConsolePreview = ({ to, subject, text }) => {
  console.log('\n--- [EMAIL CONSOLE PREVIEW] ---');
  console.log(`To: ${to}`);
  console.log(`Subject: ${subject}`);
  console.log(`Message:\n${text}`);
  console.log('-------------------------------\n');
};

const sendEmail = async ({ to, subject, text, html }) => {
  // 1. Real Gmail credentials server/.env-la irundha adha use pannum
  if (hasRealEmailConfig()) {
    try {
      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: process.env.EMAIL_USER,
          pass: process.env.EMAIL_PASS,
        },
        connectionTimeout: 5000,
        greetingTimeout: 5000,
        socketTimeout: 5000,
      });

      const info = await transporter.sendMail({
        from: `"SliceCraft Pizza" <${process.env.EMAIL_USER}>`,
        to,
        subject,
        text,
        html,
      });

      return { sent: true, messageId: info.messageId };
    } catch (error) {
      console.error(`[EMAIL] Gmail failed, falling back to console: ${error.message}`);
      printConsolePreview({ to, subject, text });
      return { sent: false, simulated: true, error: error.message };
    }
  }

  // 2. Internship demo mode: Ethereal Email (no Gmail 2SV / signup needed)
  try {
    if (!cachedTestAccount) {
      cachedTestAccount = await nodemailer.createTestAccount();
    }

    const transporter = nodemailer.createTransport({
      host: cachedTestAccount.smtp.host,
      port: cachedTestAccount.smtp.port,
      secure: cachedTestAccount.smtp.secure,
      auth: {
        user: cachedTestAccount.user,
        pass: cachedTestAccount.pass,
      },
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 5000,
    });

    const info = await transporter.sendMail({
      from: '"SliceCraft Pizza" <no-reply@slicecraft.local>',
      to,
      subject,
      text,
      html,
    });

    const previewUrl = nodemailer.getTestMessageUrl(info);
    console.log('\n--- [ETHEREAL EMAIL PREVIEW] ---');
    console.log(`To: ${to}`);
    console.log(`Subject: ${subject}`);
    if (previewUrl) {
      console.log(`Open Email Preview: ${previewUrl}`);
    }
    console.log(`Message:\n${text}`);
    console.log('--------------------------------\n');

    return { sent: true, simulated: true, previewUrl, messageId: info.messageId };
  } catch (error) {
    console.error(`[EMAIL] Ethereal unavailable, using console preview: ${error.message}`);
    printConsolePreview({ to, subject, text });
    return { sent: false, simulated: true, error: error.message };
  }
};

module.exports = sendEmail;