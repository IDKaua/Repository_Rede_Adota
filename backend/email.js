require('dotenv').config();
const nodemailer = require('nodemailer');

const smtpConfigurado = () =>
    Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

const criarTransporter = () => nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
    },
});

const escapeHtml = (valor) => String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const linha = (rotulo, valor) => {
    if (valor === undefined || valor === null || String(valor).trim() === '') return '';
    return `<tr>
        <td style="padding:8px 12px;border-bottom:1px solid #eee;color:#666;width:190px;vertical-align:top">${escapeHtml(rotulo)}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #eee;color:#222">${escapeHtml(valor)}</td>
    </tr>`;
};

const montarHtml = (titulo, intro, linhasHtml) => `<!DOCTYPE html>
<html lang="pt-BR">
<body style="font-family:Arial,sans-serif;background:#f4f6f3;padding:24px;margin:0">
  <div style="max-width:640px;margin:auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb">
    <div style="background:#1f4d3a;color:#fff;padding:20px 24px">
      <p style="margin:0;font-size:12px;letter-spacing:1px;color:#c4e17a">REDE ADOTA</p>
      <h1 style="margin:8px 0 0;font-size:22px">${escapeHtml(titulo)}</h1>
    </div>
    <div style="padding:24px">
      <p style="color:#444;line-height:1.55;margin:0 0 16px">${escapeHtml(intro)}</p>
      <table style="width:100%;border-collapse:collapse">${linhasHtml}</table>
      <p style="color:#888;font-size:12px;margin:24px 0 0">
        E-mail automático da Rede Adota. Responda esta mensagem para falar com o interessado.
      </p>
    </div>
  </div>
</body>
</html>`;

const enviarEmail = async ({ para, assunto, html, responderPara }) => {
    if (!smtpConfigurado()) {
        const erro = new Error('O servidor da plataforma ainda não está configurado para enviar e-mails.');
        erro.code = 'SMTP_NAO_CONFIGURADO';
        throw erro;
    }

    const transporter = criarTransporter();
    await transporter.sendMail({
        from: process.env.SMTP_FROM || `Rede Adota <${process.env.SMTP_USER}>`,
        to: para,
        subject: assunto,
        html,
        replyTo: responderPara || undefined,
    });
};

const enviarFormularioAdocao = async ({ ong, pet, formulario }) => {
    const linhas = [
        linha('ONG', ong.nome),
        linha('Animal', pet?.nome),
        linha('Espécie / raça', [pet?.especie, pet?.raca].filter(Boolean).join(' • ')),
        linha('Nome completo', formulario.nome),
        linha('CPF', formulario.cpf),
        linha('E-mail', formulario.email),
        linha('Telefone', formulario.telefone),
        linha('Tipo de moradia', formulario.moradia),
        linha('Possui quintal', formulario.quintal),
        linha('Outros animais', formulario.outrosAnimais),
        linha('Tempo disponível', formulario.tempo),
        linha('Aceita acompanhamento', formulario.acompanhamento),
        linha('Motivo da adoção', formulario.motivo),
        linha('Observações', formulario.observacoes),
    ].join('');

    await enviarEmail({
        para: ong.email,
        assunto: `Nova solicitação de adoção — ${pet?.nome || 'animal'} | Rede Adota`,
        responderPara: formulario.email,
        html: montarHtml(
            'Solicitação de adoção',
            `Um interessado enviou o formulário de adoção para ${ong.nome}.`,
            linhas
        ),
    });
};

const enviarFormularioDoacao = async ({ ong, formulario }) => {
    const vacinas = Array.isArray(formulario.vacinas)
        ? formulario.vacinas.join(', ')
        : formulario.vacinas;

    const linhas = [
        linha('ONG', ong.nome),
        linha('Nome completo', formulario.nome),
        linha('CPF', formulario.cpf),
        linha('E-mail', formulario.email),
        linha('Telefone', formulario.telefone),
        linha('Endereço', formulario.endereco),
        linha('Nome do animal', formulario.animal),
        linha('Espécie', formulario.especie),
        linha('Raça', formulario.raca),
        linha('Sexo', formulario.sexo),
        linha('Idade', formulario.idade),
        linha('Vacinas', vacinas),
        linha('Outras vacinas', formulario.outrasVacinas),
        linha('Descrição', formulario.descricao),
    ].join('');

    await enviarEmail({
        para: ong.email,
        assunto: `Novo formulário de doação — ${formulario.animal || 'animal'} | Rede Adota`,
        responderPara: formulario.email,
        html: montarHtml(
            'Formulário de doação',
            `Um tutor enviou um pedido de acolhimento para ${ong.nome}.`,
            linhas
        ),
    });
};

module.exports = {
    smtpConfigurado,
    enviarFormularioAdocao,
    enviarFormularioDoacao,
};
