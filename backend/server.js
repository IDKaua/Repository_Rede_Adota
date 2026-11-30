const express = require('express');
const cors = require('cors');
const bcrypt = require('bcrypt');
const pool = require('./db');
const multer = require('multer');
const sharp = require('sharp');
const path = require('path');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const { smtpConfigurado, enviarFormularioAdocao, enviarFormularioDoacao } = require('./email');

const storage = multer.memoryStorage();
const upload = multer({ 
    storage,
    limits: { fileSize: 5 * 1024 * 1024 }
});

const app = express();
app.use(cors());
app.use(express.json());

// A pasta de uploads não vai para o git, então é criada ao iniciar o servidor
fs.mkdirSync(path.join(__dirname, 'uploads'), { recursive: true });
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Garante que as colunas extras de perfil existem na tabela ONG ao iniciar o servidor
pool.query(`
    ALTER TABLE ong 
    ADD COLUMN IF NOT EXISTS responsavel VARCHAR(100), 
    ADD COLUMN IF NOT EXISTS instagram VARCHAR(100), 
    ADD COLUMN IF NOT EXISTS facebook VARCHAR(100), 
    ADD COLUMN IF NOT EXISTS site VARCHAR(100),
    ADD COLUMN IF NOT EXISTS foto_perfil TEXT;
`).catch(() => console.log('Aviso: Estrutura da tabela ONG já atualizada.'));

// Campos extras do formulário de cadastro de animal
pool.query(`
    ALTER TABLE pet
    ADD COLUMN IF NOT EXISTS personalidade TEXT,
    ADD COLUMN IF NOT EXISTS necessidades_especiais BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS descricao_necessidades TEXT;
`).catch(() => console.log('Aviso: Estrutura da tabela PET já atualizada.'));

// Campos extras do formulário de criação de evento (antes iam todos juntos na descrição)
pool.query(`
    ALTER TABLE evento
    ADD COLUMN IF NOT EXISTS tipo VARCHAR(50),
    ADD COLUMN IF NOT EXISTS hora_fim TIME,
    ADD COLUMN IF NOT EXISTS publico VARCHAR(100),
    ADD COLUMN IF NOT EXISTS destaque TEXT,
    ADD COLUMN IF NOT EXISTS requisitos JSONB DEFAULT '[]',
    ADD COLUMN IF NOT EXISTS detalhes JSONB DEFAULT '[]',
    ADD COLUMN IF NOT EXISTS observacoes TEXT;
`).catch(() => console.log('Aviso: Estrutura da tabela EVENTO já atualizada.'));

// 1. Rota de Cadastro de ONG
app.post('/api/ongs/cadastro', async (req, res) => {
    const { nome, cnpj, telefone, email, senha, rua, numero, complemento, bairro, cidade, uf } = req.body;
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const senhaHash = await bcrypt.hash(senha, 10);
        
        const queryEndereco = `INSERT INTO endereco (logradouro, numero, complemento, bairro, cidade) VALUES ($1, $2, $3, $4, $5) RETURNING id`;
        const resEndereco = await client.query(queryEndereco, [rua, numero, complemento, bairro, `${cidade} - ${uf}`]);
        
        const queryOng = `INSERT INTO ong (id_endereco, nome, cnpj, email, senha_hash, telefone) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, nome, cnpj`;
        const resOng = await client.query(queryOng, [resEndereco.rows[0].id, nome, cnpj, email, senhaHash, telefone]);

        await client.query('COMMIT');
        res.status(201).json({ mensagem: 'ONG cadastrada com sucesso!', ong: resOng.rows[0] });
    } catch (erro) {
        await client.query('ROLLBACK');
        console.error('Erro ao cadastrar ONG:', erro);
        if (erro.code === '23505') {
            if (erro.constraint === 'ong_cnpj_key') return res.status(400).json({ erro: 'Este CNPJ já se encontra registado.' });
            if (erro.constraint === 'ong_email_key') return res.status(400).json({ erro: 'Este E-mail já está a ser utilizado.' });
        }
        res.status(500).json({ erro: 'Erro interno no servidor.' });
    } finally {
        client.release();
    }
});

// 2. Rota para cadastrar Pet
app.post('/api/pets', upload.array('fotos', 5), async (req, res) => {
    const { id_ong, nome, especie, raca, sexo, idade_meses, porte, condicao_saude, descricao, personalidade, necessidades_especiais, descricao_necessidades } = req.body;
    if (!req.files || req.files.length === 0) return res.status(400).json({ erro: 'Envie pelo menos uma foto.' });

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const queryPet = `INSERT INTO pet (id_ong, nome, especie, raca, sexo, idade_meses, porte, condicao_saude, descricao, personalidade, necessidades_especiais, descricao_necessidades) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`;
        const resPet = await client.query(queryPet, [id_ong, nome, especie, raca, sexo, idade_meses, porte, condicao_saude, descricao, personalidade || null, necessidades_especiais === 'true', descricao_necessidades || null]);
        const petId = resPet.rows[0].id;

        const processamentoFotos = req.files.map(async (file, index) => {
            const nomeUnico = `pet-${petId}-${Date.now()}-${index}.webp`;
            const caminhoFicheiro = path.join(__dirname, 'uploads', nomeUnico);
            await sharp(file.buffer).resize(800, 800, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toFile(caminhoFicheiro);
            const urlFoto = `/uploads/${nomeUnico}`;
            await client.query(`INSERT INTO foto_pet (id_pet, url_foto, foto_capa) VALUES ($1, $2, $3)`, [petId, urlFoto, index === 0]);
            return urlFoto;
        });

        const fotosSalvas = await Promise.all(processamentoFotos);
        await client.query('COMMIT'); 
        res.status(201).json({ mensagem: 'Pet cadastrado!', petId, fotos: fotosSalvas });
    } catch (erro) {
        await client.query('ROLLBACK');
        console.error('Erro ao cadastrar pet:', erro);
        res.status(500).json({ erro: 'Falha ao cadastrar o animal.' });
    } finally {
        client.release();
    }
}); 

const buscarOngParaEmail = async (client, idOng) => {
    const resultado = await client.query('SELECT id, nome, email FROM ong WHERE id = $1', [idOng]);
    return resultado.rows[0] || null;
};

// 3. Rota de Solicitação de Adoção
app.post('/api/solicitacoes/adocao', async (req, res) => {
    const { id_ong, id_pet, nome, cpf, email, telefone, moradia, quintal, outrosAnimais, motivo, tempo, acompanhamento, observacoes } = req.body;
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const ong = await buscarOngParaEmail(client, id_ong);
        if (!ong) {
            await client.query('ROLLBACK');
            return res.status(404).json({ erro: 'ONG não encontrada.' });
        }
        if (!ong.email) {
            await client.query('ROLLBACK');
            return res.status(400).json({ erro: 'Esta ONG ainda não possui e-mail cadastrado.' });
        }

        const pet = id_pet
            ? (await client.query('SELECT id, nome, especie, raca FROM pet WHERE id = $1', [id_pet])).rows[0]
            : null;

        const resSolicitacao = await client.query(
            `INSERT INTO solicitacao (id_ong, tipo, nome_completo, cpf, email, telefone) VALUES ($1, 'Adoção', $2, $3, $4, $5) RETURNING id`,
            [id_ong, nome, cpf, email, telefone]
        );
        await client.query(
            `INSERT INTO formulario_adocao (id_solicitacao, id_pet, tipo_moradia, possui_quintal, possui_outros_animais, motivo_adocao, tempo_disponivel, aceita_acompanhamento, observacoes) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            [resSolicitacao.rows[0].id, id_pet, moradia, quintal, outrosAnimais, motivo, tempo, acompanhamento, observacoes]
        );

        await enviarFormularioAdocao({
            ong,
            pet,
            formulario: { nome, cpf, email, telefone, moradia, quintal, outrosAnimais, motivo, tempo, acompanhamento, observacoes },
        });

        await client.query('COMMIT');
        res.status(201).json({ mensagem: `Solicitação enviada para o e-mail de ${ong.nome}.` });
    } catch (erro) {
        await client.query('ROLLBACK');
        console.error('Erro adoção:', erro);
        if (erro.code === 'SMTP_NAO_CONFIGURADO') {
            return res.status(503).json({ erro: erro.message });
        }
        res.status(500).json({ erro: 'Não foi possível enviar o formulário para o e-mail da ONG.' });
    } finally {
        client.release();
    }
});

// 4. Rota de Formulário de Doação
app.post('/api/solicitacoes/doacao', async (req, res) => {
    const { id_ong, nome, cpf, email, telefone, endereco, animal, especie, raca, sexo, idade, vacinas, outrasVacinas, descricao } = req.body;
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const ong = await buscarOngParaEmail(client, id_ong);
        if (!ong) {
            await client.query('ROLLBACK');
            return res.status(404).json({ erro: 'ONG não encontrada.' });
        }
        if (!ong.email) {
            await client.query('ROLLBACK');
            return res.status(400).json({ erro: 'Esta ONG ainda não possui e-mail cadastrado.' });
        }

        const resSolicitacao = await client.query(
            `INSERT INTO solicitacao (id_ong, tipo, nome_completo, cpf, email, telefone) VALUES ($1, 'Doação', $2, $3, $4, $5) RETURNING id`,
            [id_ong, nome, cpf, email, telefone]
        );
        await client.query(
            `INSERT INTO formulario_doacao (id_solicitacao, endereco_completo, nome_animal, especie, raca, sexo, idade, vacinas_tomadas, descricao_adicional) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            [resSolicitacao.rows[0].id, endereco, animal, especie, raca, sexo, idade, Array.isArray(vacinas) ? vacinas.join(', ') : vacinas, descricao]
        );

        await enviarFormularioDoacao({
            ong,
            formulario: { nome, cpf, email, telefone, endereco, animal, especie, raca, sexo, idade, vacinas, outrasVacinas, descricao },
        });

        await client.query('COMMIT');
        res.status(201).json({ mensagem: `Formulário enviado para o e-mail de ${ong.nome}.` });
    } catch (erro) {
        await client.query('ROLLBACK');
        console.error('Erro doação:', erro);
        if (erro.code === 'SMTP_NAO_CONFIGURADO') {
            return res.status(503).json({ erro: erro.message });
        }
        res.status(500).json({ erro: 'Não foi possível enviar o formulário para o e-mail da ONG.' });
    } finally {
        client.release();
    }
});

// 5. Rota Listar Pets
app.get('/api/pets', async (req, res) => {
    try {
        // Junção corrigida com a tabela endereco para obter a cidade
        const query = `
            SELECT p.*, o.nome AS ong_nome, e.cidade AS ong_cidade,
            COALESCE(json_agg(json_build_object('id', f.id, 'url_foto', f.url_foto, 'foto_capa', f.foto_capa)) FILTER (WHERE f.id IS NOT NULL), '[]') AS fotos
            FROM pet p 
            LEFT JOIN ong o ON p.id_ong = o.id 
            LEFT JOIN endereco e ON o.id_endereco = e.id
            LEFT JOIN foto_pet f ON p.id = f.id_pet
            GROUP BY p.id, o.nome, e.cidade 
            ORDER BY p.data_cadastro DESC;
        `;
        const result = await pool.query(query);
        res.status(200).json(result.rows);
    } catch (erro) {
        console.error('Erro Listar Pets:', erro);
        res.status(500).json({ erro: 'Falha ao carregar animais.' });
    }
});

// 6. Rota Listar ONGs
app.get('/api/ongs', async (req, res) => {
    try {
        const query = `
            SELECT o.*, e.logradouro, e.numero, e.complemento, e.bairro, e.cidade
            FROM ong o 
            LEFT JOIN endereco e ON o.id_endereco = e.id 
            ORDER BY o.nome ASC;
        `;
        const result = await pool.query(query);
        res.status(200).json(result.rows);
    } catch (erro) {
        console.error('Erro Listar ONGs:', erro);
        res.status(500).json({ erro: 'Falha ao carregar ONGs.' });
    }
});

// 6b. Rota Detalhes ONG (por ID)
app.get('/api/ongs/:id', async (req, res) => {
    try {
        const query = `
            SELECT o.*, e.logradouro, e.numero, e.complemento, e.bairro, e.cidade
            FROM ong o
            LEFT JOIN endereco e ON o.id_endereco = e.id
            WHERE o.id = $1;
        `;
        const result = await pool.query(query, [req.params.id]);
        if (result.rows.length === 0) return res.status(404).json({ erro: 'ONG não encontrada.' });
        res.status(200).json(result.rows[0]);
    } catch (erro) {
        console.error('Erro Detalhes ONG:', erro);
        res.status(500).json({ erro: 'Falha ao carregar a ONG.' });
    }
});

// 7. Rota Detalhes Pet
app.get('/api/pets/:id', async (req, res) => {
    try {
        const query = `
            SELECT p.*, o.nome AS ong_nome, o.telefone AS ong_telefone, o.email AS ong_email, e.cidade AS ong_cidade,
            COALESCE(json_agg(json_build_object('id', f.id, 'url_foto', f.url_foto, 'foto_capa', f.foto_capa)) FILTER (WHERE f.id IS NOT NULL), '[]') AS fotos
            FROM pet p 
            LEFT JOIN ong o ON p.id_ong = o.id 
            LEFT JOIN endereco e ON o.id_endereco = e.id
            LEFT JOIN foto_pet f ON p.id = f.id_pet
            WHERE p.id = $1 
            GROUP BY p.id, o.nome, o.telefone, o.email, e.cidade;
        `;
        const result = await pool.query(query, [req.params.id]);
        if (result.rows.length === 0) return res.status(404).json({ erro: 'Animal não encontrado.' });
        res.status(200).json(result.rows[0]);
    } catch (erro) {
        console.error('Erro Detalhes Pet:', erro);
        res.status(500).json({ erro: 'Falha ao carregar o animal.' });
    }
});

// 8. Rota Criar Evento
app.post('/api/eventos', upload.single('imagem'), async (req, res) => {
    const { id_ong, titulo, data, hora_inicio, hora_fim, local_texto, descricao, tipo, publico, destaque, requisitos, detalhes, observacoes } = req.body;
    if (!id_ong || !titulo || !data || !hora_inicio) return res.status(400).json({ erro: 'Preencha os campos obrigatórios do evento.' });

    // Listas chegam como texto JSON por causa do envio em multipart (por causa da imagem)
    const lerLista = (valor) => {
        try {
            const lista = JSON.parse(valor);
            return JSON.stringify(Array.isArray(lista) ? lista : []);
        } catch {
            return '[]';
        }
    };

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        let urlImagem = null;
        if (req.file) {
            // 3:2, a mesma proporção dos cards de evento
            const nomeUnico = `evento-${Date.now()}.webp`;
            await sharp(req.file.buffer).resize(1200, 800, { fit: 'cover' }).webp({ quality: 80 }).toFile(path.join(__dirname, 'uploads', nomeUnico));
            urlImagem = `/uploads/${nomeUnico}`;
        }
        const resEndereco = await client.query(`INSERT INTO endereco (logradouro, bairro, cidade) VALUES ($1, 'Não informado', 'Não informado') RETURNING id`, [local_texto || 'Local não especificado']);
        const queryEvento = `
            INSERT INTO evento (id_endereco, id_ong, titulo_evento, descricao, data_evento, hora_evento, url_imagem, tipo, hora_fim, publico, destaque, requisitos, detalhes, observacoes)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id
        `;
        const resEvento = await client.query(queryEvento, [
            resEndereco.rows[0].id, id_ong, titulo, descricao, data, hora_inicio, urlImagem,
            tipo, hora_fim || null, publico, destaque, lerLista(requisitos), lerLista(detalhes), observacoes || null,
        ]);
        await client.query('COMMIT');
        res.status(201).json({ mensagem: 'Evento criado!', eventoId: resEvento.rows[0].id, url_imagem: urlImagem });
    } catch (erro) {
        await client.query('ROLLBACK');
        console.error('Erro ao criar evento:', erro);
        res.status(500).json({ erro: 'Falha ao criar o evento.' });
    } finally {
        client.release();
    }
});

// 9. Rota Login
app.post('/api/ongs/login', async (req, res) => {
    const { cnpj, senha } = req.body;
    try {
        const result = await pool.query('SELECT * FROM ong WHERE cnpj = $1', [cnpj]);
        if (result.rows.length === 0) return res.status(401).json({ erro: 'CNPJ não encontrado.' });
        const ong = result.rows[0];
        const senhaValida = await bcrypt.compare(senha, ong.senha_hash);
        if (!senhaValida) return res.status(401).json({ erro: 'Senha incorreta.' });
        const token = jwt.sign({ id: ong.id, cnpj: ong.cnpj }, process.env.JWT_SECRET || 'chave', { expiresIn: '7d' });
        res.status(200).json({ mensagem: 'Login efetuado com sucesso!', token, ong: { id: ong.id, nome: ong.nome, cnpj: ong.cnpj, email: ong.email, foto_perfil: ong.foto_perfil } });
    } catch (erro) {
        res.status(500).json({ erro: 'Erro no login.' });
    }
});

// 10. Rota Listar Eventos
app.get('/api/eventos', async (req, res) => {
    try {
        const query = `
            SELECT e.*, o.nome AS ong_nome, ender.logradouro AS local_texto,
            -- Data e hora como texto para o fuso horário não mudar o dia no navegador
            to_char(e.data_evento::date, 'YYYY-MM-DD') AS data_iso,
            to_char(e.hora_evento::time, 'HH24:MI') AS hora_inicio_texto,
            to_char(e.hora_fim, 'HH24:MI') AS hora_fim_texto
            FROM evento e
            LEFT JOIN ong o ON e.id_ong = o.id 
            LEFT JOIN endereco ender ON e.id_endereco = ender.id 
            ORDER BY e.data_evento ASC;
        `;
        const result = await pool.query(query);
        res.status(200).json(result.rows);
    } catch (erro) {
        res.status(500).json({ erro: 'Falha ao carregar eventos.' });
    }
});

// 11. Rota Atualizar ONG
app.put('/api/ongs/:id', async (req, res) => {
    const { id } = req.params;
    const { descricao, telefone, email, responsavel, instagram, facebook, site } = req.body;
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const queryUpdate = `
            UPDATE ong 
            SET descricao = $1, telefone = $2, email = $3, responsavel = $4, instagram = $5, facebook = $6, site = $7
            WHERE id = $8 RETURNING *;
        `;
        const result = await client.query(queryUpdate, [descricao, telefone, email, responsavel, instagram, facebook, site, id]);

        if (result.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ erro: 'ONG não encontrada.' });
        }

        await client.query('COMMIT');
        res.status(200).json({ mensagem: 'Perfil atualizado com sucesso!', ong: result.rows[0] });
    } catch (erro) {
        await client.query('ROLLBACK');
        console.error('Erro Atualizar ONG:', erro);
        res.status(500).json({ erro: 'Erro interno ao atualizar os dados.' });
    } finally {
        client.release();
    }
});

// 12. Rota Atualizar Foto de Perfil da ONG
app.put('/api/ongs/:id/foto', upload.single('foto'), async (req, res) => {
    const { id } = req.params;
    if (!req.file) return res.status(400).json({ erro: 'Envie uma imagem para atualizar a foto de perfil.' });

    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
        try {
            const decoded = jwt.verify(authHeader.slice(7), process.env.JWT_SECRET || 'chave');
            if (Number(decoded.id) !== Number(id)) {
                return res.status(403).json({ erro: 'Você não tem permissão para alterar a foto desta ONG.' });
            }
        } catch {
            return res.status(401).json({ erro: 'Sessão inválida. Faça login novamente.' });
        }
    }

    try {
        const atual = await pool.query('SELECT foto_perfil FROM ong WHERE id = $1', [id]);
        if (atual.rows.length === 0) return res.status(404).json({ erro: 'ONG não encontrada.' });

        const nomeUnico = `ong-${id}-${Date.now()}.webp`;
        const caminhoFicheiro = path.join(__dirname, 'uploads', nomeUnico);
        await sharp(req.file.buffer).resize(400, 400, { fit: 'cover' }).webp({ quality: 85 }).toFile(caminhoFicheiro);
        const urlFoto = `/uploads/${nomeUnico}`;

        const result = await pool.query(
            'UPDATE ong SET foto_perfil = $1 WHERE id = $2 RETURNING *;',
            [urlFoto, id]
        );

        const fotoAntiga = atual.rows[0].foto_perfil;
        if (fotoAntiga && fotoAntiga.startsWith('/uploads/')) {
            const caminhoAntigo = path.join(__dirname, 'uploads', path.basename(fotoAntiga));
            fs.unlink(caminhoAntigo, () => {});
        }

        res.status(200).json({ mensagem: 'Foto de perfil atualizada com sucesso!', foto_perfil: urlFoto, ong: result.rows[0] });
    } catch (erro) {
        console.error('Erro ao atualizar foto da ONG:', erro);
        res.status(500).json({ erro: 'Erro interno ao atualizar a foto de perfil.' });
    }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`Servidor rodando na porta ${PORT}`);
    if (!smtpConfigurado()) {
        console.warn('Aviso: SMTP não configurado. Formulários de adoção e doação não serão enviados por e-mail.');
    }
});