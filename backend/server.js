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
const formatosPermitidos = ['image/jpeg', 'image/png', 'image/webp'];

const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (formatosPermitidos.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Formato de imagem inválido. Envie apenas JPG, PNG ou WebP.'));
        }
    }
});

const app = express();
app.use(cors());
app.use(express.json());

// A pasta de uploads não vai para o git, então é criada ao iniciar o servidor
const pastaUploads = path.join(__dirname, 'uploads');
fs.mkdirSync(pastaUploads, { recursive: true });
app.use('/uploads', express.static(pastaUploads));

// Colunas públicas da ONG (nunca expõe senha_hash)
const CAMPOS_PUBLICOS_ONG = `
    o.id, o.id_endereco, o.nome, o.cnpj, o.email, o.descricao, o.telefone,
    o.capacidade_atual, o.chave_pix, o.responsavel, o.instagram, o.facebook, o.site, o.foto_perfil,
    e.logradouro, e.numero, e.complemento, e.bairro, e.cidade
`;

// Remove arquivo físico da pasta uploads de forma segura (ignora se já não existir)
const removerArquivoUpload = async (urlFoto) => {
    if (!urlFoto || typeof urlFoto !== 'string' || !urlFoto.startsWith('/uploads/')) return;
    const nomeArquivo = path.basename(urlFoto);
    const caminhoCompleto = path.join(pastaUploads, nomeArquivo);
    try {
        await fs.promises.unlink(caminhoCompleto);
    } catch (erro) {
        if (erro.code !== 'ENOENT') {
            console.error('Aviso ao remover arquivo:', caminhoCompleto, erro.message);
        }
    }
};

// Helpers para tratar listas e idade vindas do formulário de doação
const lerListaTexto = (valor) => {
    if (!valor) return [];
    if (Array.isArray(valor)) return valor.map((v) => String(v).trim()).filter(Boolean);
    try {
        const parsed = JSON.parse(valor);
        if (Array.isArray(parsed)) return parsed.map((v) => String(v).trim()).filter(Boolean);
    } catch {
        // Segue como texto separado por vírgula
    }
    return String(valor).split(',').map((v) => v.trim()).filter(Boolean);
};

const converterIdadeParaMeses = (valor) => {
    if (!valor) return 12;
    const texto = String(valor).toLowerCase();
    const matchAnos = texto.match(/(\d+)\s*ano/);
    const matchMeses = texto.match(/(\d+)\s*m[eê]s/);
    let total = 0;
    if (matchAnos) total += Number(matchAnos[1]) * 12;
    if (matchMeses) total += Number(matchMeses[1]);
    if (total > 0) return total;

    const apenasNumero = texto.match(/\d+/);
    if (apenasNumero) {
        const numero = Number(apenasNumero[0]);
        return numero <= 20 ? numero * 12 : numero;
    }
    return 12;
};

// Middleware para proteger rotas privadas da ONG
const autenticarOng = (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ erro: 'Acesso não autorizado. Faça login como ONG.' });
    }

    const token = authHeader.split(' ')[1];
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'chave');
        req.ong = decoded;
        next();
    } catch (erro) {
        return res.status(401).json({ erro: 'Sessão expirada ou inválida. Faça login novamente.' });
    }
};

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

// Campos extras do formulário de criação de evento (incluindo url_imagem para bancos criados do zero)
pool.query(`
    ALTER TABLE evento
    ADD COLUMN IF NOT EXISTS url_imagem TEXT,
    ADD COLUMN IF NOT EXISTS tipo VARCHAR(50),
    ADD COLUMN IF NOT EXISTS hora_fim TIME,
    ADD COLUMN IF NOT EXISTS publico VARCHAR(100),
    ADD COLUMN IF NOT EXISTS destaque TEXT,
    ADD COLUMN IF NOT EXISTS requisitos JSONB DEFAULT '[]',
    ADD COLUMN IF NOT EXISTS detalhes JSONB DEFAULT '[]',
    ADD COLUMN IF NOT EXISTS observacoes TEXT;
`).catch(() => console.log('Aviso: Estrutura da tabela EVENTO já atualizada.'));

// Campos extras do formulário de doação (fotos, porte, cuidados e referência do pet criado na aprovação)
pool.query(`
    ALTER TABLE formulario_doacao
    ADD COLUMN IF NOT EXISTS fotos JSONB DEFAULT '[]',
    ADD COLUMN IF NOT EXISTS porte VARCHAR(50),
    ADD COLUMN IF NOT EXISTS cuidados TEXT,
    ADD COLUMN IF NOT EXISTS id_pet_criado INT REFERENCES pet(id) ON DELETE SET NULL;
`).catch(() => console.log('Aviso: Estrutura da tabela FORMULARIO_DOACAO já atualizada.'));

// 1. Rota de Cadastro de ONG
app.post('/api/ongs/cadastro', async (req, res) => {
    const { nome, cnpj, telefone, email, senha, rua, numero, complemento, bairro, cidade, uf } = req.body;
    if (!nome || !cnpj || !email || !senha) {
        return res.status(400).json({ erro: 'Preencha os campos obrigatórios para o cadastro.' });
    }

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const senhaHash = await bcrypt.hash(senha, 10);

        const queryEndereco = `INSERT INTO endereco (logradouro, numero, complemento, bairro, cidade) VALUES ($1, $2, $3, $4, $5) RETURNING id`;
        const resEndereco = await client.query(queryEndereco, [rua, numero, complemento, bairro, `${cidade} - ${uf}`]);

        const queryOng = `INSERT INTO ong (id_endereco, nome, cnpj, email, senha_hash, telefone) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, nome, cnpj, email`;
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

// 2. Rota para cadastrar Pet (protegida)
app.post('/api/pets', autenticarOng, upload.array('fotos', 5), async (req, res) => {
    const id_ong = req.ong.id;
    const { nome, especie, raca, sexo, idade_meses, porte, condicao_saude, descricao, personalidade, necessidades_especiais, descricao_necessidades } = req.body;

    if (!nome || !especie) return res.status(400).json({ erro: 'Informe o nome e a espécie do animal.' });
    if (!req.files || req.files.length === 0) return res.status(400).json({ erro: 'Envie pelo menos uma foto.' });

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const queryPet = `
            INSERT INTO pet (id_ong, nome, especie, raca, sexo, idade_meses, porte, condicao_saude, descricao, personalidade, necessidades_especiais, descricao_necessidades)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
            RETURNING id
        `;
        const resPet = await client.query(queryPet, [
            id_ong, nome, especie, raca || 'SRD', sexo, idade_meses, porte,
            condicao_saude, descricao, personalidade || null,
            necessidades_especiais === 'true' || necessidades_especiais === true,
            descricao_necessidades || null
        ]);
        const petId = resPet.rows[0].id;

        const processamentoFotos = req.files.map(async (file, index) => {
            const nomeUnico = `pet-${petId}-${Date.now()}-${index}.webp`;
            const caminhoFicheiro = path.join(pastaUploads, nomeUnico);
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
    if (!id_ong || !id_pet || !nome || !cpf || !email || !telefone) {
        return res.status(400).json({ erro: 'Preencha todos os campos obrigatórios da solicitação.' });
    }

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const ong = await buscarOngParaEmail(client, id_ong);
        if (!ong) {
            await client.query('ROLLBACK');
            return res.status(404).json({ erro: 'ONG não encontrada.' });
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
            [resSolicitacao.rows[0].id, id_pet, moradia, quintal, outrosAnimais, motivo, tempo, acompanhamento, observacoes || null]
        );

        await client.query('COMMIT');

        if (smtpConfigurado() && ong.email) {
            try {
                await enviarFormularioAdocao({
                    ong,
                    pet,
                    formulario: { nome, cpf, email, telefone, moradia, quintal, outrosAnimais, motivo, tempo, acompanhamento, observacoes },
                });
            } catch (erroEmail) {
                console.error('Aviso: solicitação salva no banco, mas falhou envio de e-mail:', erroEmail.message);
            }
        }

        res.status(201).json({ mensagem: `Solicitação enviada para ${ong.nome}!` });
    } catch (erro) {
        await client.query('ROLLBACK');
        console.error('Erro adoção:', erro);
        res.status(500).json({ erro: 'Não foi possível enviar o formulário de adoção.' });
    } finally {
        client.release();
    }
});

// 4. Rota de Formulário de Doação (com upload de até 5 fotos, porte, cuidados e notificação por e-mail se SMTP ativo)
app.post('/api/solicitacoes/doacao', upload.array('fotos', 5), async (req, res) => {
    const {
        id_ong, nome, cpf, email, telefone, endereco,
        animal, especie, raca, sexo, idade, porte,
        vacinas, outrasVacinas, cuidados, descricao
    } = req.body;

    if (!id_ong || !nome || !cpf || !email || !telefone || !animal) {
        return res.status(400).json({ erro: 'Preencha todos os campos obrigatórios do formulário de doação.' });
    }

    const listaVacinasArray = lerListaTexto(vacinas);
    const listaVacinas = [
        ...listaVacinasArray,
        ...(outrasVacinas && String(outrasVacinas).trim() ? [String(outrasVacinas).trim()] : [])
    ].join(', ');

    const listaCuidados = lerListaTexto(cuidados).join(', ');

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const ong = await buscarOngParaEmail(client, id_ong);
        if (!ong) {
            await client.query('ROLLBACK');
            return res.status(404).json({ erro: 'ONG não encontrada.' });
        }

        const resSolicitacao = await client.query(
            `INSERT INTO solicitacao (id_ong, tipo, nome_completo, cpf, email, telefone) VALUES ($1, 'Doação', $2, $3, $4, $5) RETURNING id`,
            [id_ong, nome, cpf, email, telefone]
        );
        const solicitacaoId = resSolicitacao.rows[0].id;

        const arquivos = req.files || [];
        const fotosSalvas = await Promise.all(
            arquivos.map(async (file, index) => {
                const nomeUnico = `doacao-${solicitacaoId}-${Date.now()}-${index}.webp`;
                const caminhoFicheiro = path.join(pastaUploads, nomeUnico);
                await sharp(file.buffer)
                    .resize(800, 800, { fit: 'inside', withoutEnlargement: true })
                    .webp({ quality: 80 })
                    .toFile(caminhoFicheiro);
                return `/uploads/${nomeUnico}`;
            })
        );

        await client.query(
            `INSERT INTO formulario_doacao
                (id_solicitacao, endereco_completo, nome_animal, especie, raca, sexo, idade, porte, vacinas_tomadas, cuidados, descricao_adicional, fotos)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
            [
                solicitacaoId,
                endereco,
                animal,
                especie,
                raca || 'SRD',
                sexo,
                idade,
                porte || 'Médio',
                listaVacinas || 'Nenhuma informada',
                listaCuidados || null,
                descricao,
                JSON.stringify(fotosSalvas)
            ]
        );

        await client.query('COMMIT');

        if (smtpConfigurado() && ong.email) {
            try {
                await enviarFormularioDoacao({
                    ong,
                    formulario: {
                        nome, cpf, email, telefone, endereco,
                        animal, especie, raca, sexo, idade,
                        vacinas: listaVacinasArray, outrasVacinas, descricao
                    },
                });
            } catch (erroEmail) {
                console.error('Aviso: doação salva no banco, mas falhou envio de e-mail:', erroEmail.message);
            }
        }

        res.status(201).json({ mensagem: `Formulário enviado para ${ong.nome}!`, fotos: fotosSalvas });
    } catch (erro) {
        await client.query('ROLLBACK');
        console.error('Erro doação:', erro);
        res.status(500).json({ erro: 'Não foi possível enviar o formulário de doação.' });
    } finally {
        client.release();
    }
});

// 5. Rota Listar Pets
app.get('/api/pets', async (req, res) => {
    try {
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

// 6. Rota Listar ONGs (sem senha_hash)
app.get('/api/ongs', async (req, res) => {
    try {
        const query = `
            SELECT ${CAMPOS_PUBLICOS_ONG}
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

// 6b. Rota Detalhes ONG por ID (sem senha_hash)
app.get('/api/ongs/:id', async (req, res) => {
    try {
        const query = `
            SELECT ${CAMPOS_PUBLICOS_ONG}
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

// 8. Rota Criar Evento (protegida)
app.post('/api/eventos', autenticarOng, upload.single('imagem'), async (req, res) => {
    const id_ong = req.ong.id;
    const { titulo, data, hora_inicio, hora_fim, local_texto, descricao, tipo, publico, destaque, requisitos, detalhes, observacoes } = req.body;
    if (!titulo || !data || !hora_inicio) return res.status(400).json({ erro: 'Preencha os campos obrigatórios do evento.' });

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
            const nomeUnico = `evento-${Date.now()}.webp`;
            await sharp(req.file.buffer).resize(1200, 800, { fit: 'cover' }).webp({ quality: 80 }).toFile(path.join(pastaUploads, nomeUnico));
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
        res.status(200).json({
            mensagem: 'Login efetuado com sucesso!',
            token,
            ong: { id: ong.id, nome: ong.nome, cnpj: ong.cnpj, email: ong.email, foto_perfil: ong.foto_perfil }
        });
    } catch (erro) {
        console.error('Erro no login:', erro);
        res.status(500).json({ erro: 'Erro no login.' });
    }
});

// 10. Rota Listar Eventos
app.get('/api/eventos', async (req, res) => {
    try {
        const query = `
            SELECT e.*, o.nome AS ong_nome, ender.logradouro AS local_texto,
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
        console.error('Erro Listar Eventos:', erro);
        res.status(500).json({ erro: 'Falha ao carregar eventos.' });
    }
});

// 11. Rota Atualizar ONG (protegida + atualiza endereço + sem retornar senha_hash)
app.put('/api/ongs/:id', autenticarOng, async (req, res) => {
    const ongId = Number(req.params.id);
    if (req.ong.id !== ongId) {
        return res.status(403).json({ erro: 'Você não tem permissão para editar o perfil desta ONG.' });
    }

    const {
        descricao, telefone, email, responsavel, instagram, facebook, site,
        logradouro, numero, complemento, bairro, cidade
    } = req.body;

    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        const atual = await client.query('SELECT id, id_endereco FROM ong WHERE id = $1', [ongId]);
        if (atual.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ erro: 'ONG não encontrada.' });
        }

        let idEndereco = atual.rows[0].id_endereco;
        const temDadosEndereco = [logradouro, numero, complemento, bairro, cidade].some((v) => v !== undefined);

        if (temDadosEndereco) {
            if (idEndereco) {
                await client.query(
                    `UPDATE endereco
                     SET logradouro = COALESCE($1, logradouro),
                         numero = COALESCE($2, numero),
                         complemento = COALESCE($3, complemento),
                         bairro = COALESCE($4, bairro),
                         cidade = COALESCE($5, cidade)
                     WHERE id = $6`,
                    [logradouro, numero, complemento, bairro, cidade, idEndereco]
                );
            } else if (logradouro) {
                const novoEnd = await client.query(
                    `INSERT INTO endereco (logradouro, numero, complemento, bairro, cidade)
                     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
                    [logradouro, numero || '', complemento || '', bairro || 'Não informado', cidade || 'Não informado']
                );
                idEndereco = novoEnd.rows[0].id;
            }
        }

        await client.query(
            `UPDATE ong
             SET id_endereco = $1, descricao = $2, telefone = $3, email = $4,
                 responsavel = $5, instagram = $6, facebook = $7, site = $8
             WHERE id = $9`,
            [idEndereco, descricao, telefone, email, responsavel, instagram, facebook, site, ongId]
        );

        const ongAtualizada = await client.query(
            `SELECT ${CAMPOS_PUBLICOS_ONG}
             FROM ong o
             LEFT JOIN endereco e ON o.id_endereco = e.id
             WHERE o.id = $1`,
            [ongId]
        );

        await client.query('COMMIT');
        res.status(200).json({ mensagem: 'Perfil atualizado com sucesso!', ong: ongAtualizada.rows[0] });
    } catch (erro) {
        await client.query('ROLLBACK');
        console.error('Erro Atualizar ONG:', erro);
        if (erro.code === '23505' && erro.constraint === 'ong_email_key') {
            return res.status(400).json({ erro: 'Este E-mail já está em uso por outra ONG.' });
        }
        res.status(500).json({ erro: 'Erro interno ao atualizar os dados.' });
    } finally {
        client.release();
    }
});

// 12. Rota Atualizar Foto de Perfil da ONG (protegida)
app.put('/api/ongs/:id/foto', autenticarOng, upload.single('foto'), async (req, res) => {
    const ongId = Number(req.params.id);
    if (req.ong.id !== ongId) {
        return res.status(403).json({ erro: 'Você não tem permissão para alterar a foto desta ONG.' });
    }
    if (!req.file) {
        return res.status(400).json({ erro: 'Envie uma imagem para atualizar a foto de perfil.' });
    }

    try {
        const atual = await pool.query('SELECT foto_perfil FROM ong WHERE id = $1', [ongId]);
        if (atual.rows.length === 0) return res.status(404).json({ erro: 'ONG não encontrada.' });

        const nomeUnico = `ong-${ongId}-${Date.now()}.webp`;
        const caminhoFicheiro = path.join(pastaUploads, nomeUnico);
        await sharp(req.file.buffer).resize(400, 400, { fit: 'cover' }).webp({ quality: 85 }).toFile(caminhoFicheiro);
        const urlFoto = `/uploads/${nomeUnico}`;

        await pool.query('UPDATE ong SET foto_perfil = $1 WHERE id = $2;', [urlFoto, ongId]);

        const ongAtualizada = await pool.query(
            `SELECT ${CAMPOS_PUBLICOS_ONG}
             FROM ong o
             LEFT JOIN endereco e ON o.id_endereco = e.id
             WHERE o.id = $1`,
            [ongId]
        );

        await removerArquivoUpload(atual.rows[0].foto_perfil);

        res.status(200).json({
            mensagem: 'Foto de perfil atualizada com sucesso!',
            foto_perfil: urlFoto,
            ong: ongAtualizada.rows[0]
        });
    } catch (erro) {
        console.error('Erro ao atualizar foto da ONG:', erro);
        res.status(500).json({ erro: 'Erro interno ao atualizar a foto de perfil.' });
    }
});

// 13. Rota Listar Solicitações (Adoção e Doação) de uma ONG
app.get('/api/ongs/:id/solicitacoes', autenticarOng, async (req, res) => {
    const ongId = Number(req.params.id);

    if (req.ong.id !== ongId) {
        return res.status(403).json({ erro: 'Você não tem permissão para acessar as solicitações desta ONG.' });
    }

    try {
        const query = `
            SELECT
                s.id,
                s.id_ong,
                s.tipo,
                s.nome_completo,
                s.cpf,
                s.email,
                s.telefone,
                s.status,
                s.data_solicitacao,
                fa.id_pet,
                p.nome AS pet_nome,
                p.especie AS pet_especie,
                p.raca AS pet_raca,
                (
                    SELECT fp.url_foto
                    FROM foto_pet fp
                    WHERE fp.id_pet = p.id
                    ORDER BY fp.foto_capa DESC, fp.id ASC
                    LIMIT 1
                ) AS pet_foto,
                fa.tipo_moradia,
                fa.possui_quintal,
                fa.possui_outros_animais,
                fa.motivo_adocao,
                fa.tempo_disponivel,
                fa.aceita_acompanhamento,
                fa.observacoes,
                fd.endereco_completo,
                fd.nome_animal,
                fd.especie AS doacao_especie,
                fd.raca AS doacao_raca,
                fd.sexo AS doacao_sexo,
                fd.idade AS doacao_idade,
                fd.porte AS doacao_porte,
                fd.vacinas_tomadas,
                fd.cuidados AS doacao_cuidados,
                fd.descricao_adicional,
                COALESCE(fd.fotos, '[]'::jsonb) AS doacao_fotos,
                fd.id_pet_criado
            FROM solicitacao s
            LEFT JOIN formulario_adocao fa ON fa.id_solicitacao = s.id
            LEFT JOIN pet p ON p.id = fa.id_pet
            LEFT JOIN formulario_doacao fd ON fd.id_solicitacao = s.id
            WHERE s.id_ong = $1
            ORDER BY s.data_solicitacao DESC;
        `;
        const result = await pool.query(query, [ongId]);
        res.status(200).json(result.rows);
    } catch (erro) {
        console.error('Erro Listar Solicitações:', erro);
        res.status(500).json({ erro: 'Falha ao carregar solicitações.' });
    }
});

// 14. Rota Atualizar Status da Solicitação (ao aprovar Doação, publica o animal automaticamente)
app.patch('/api/solicitacoes/:id/status', autenticarOng, async (req, res) => {
    const { id } = req.params;
    const { status } = req.body;
    const statusPermitidos = ['Solicitado', 'Aprovado', 'Recusado'];

    if (!statusPermitidos.includes(status)) {
        return res.status(400).json({ erro: 'Status inválido. Use: Solicitado, Aprovado ou Recusado.' });
    }

    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        const result = await client.query(
            `UPDATE solicitacao SET status = $1 WHERE id = $2 AND id_ong = $3 RETURNING *`,
            [status, id, req.ong.id]
        );

        if (result.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ erro: 'Solicitação não encontrada ou sem permissão para alterar.' });
        }

        const solicitacao = result.rows[0];
        let petCriadoId = null;

        if (solicitacao.tipo === 'Doação' && status === 'Aprovado') {
            const resDoacao = await client.query(
                `SELECT * FROM formulario_doacao WHERE id_solicitacao = $1`,
                [solicitacao.id]
            );

            if (resDoacao.rows.length > 0) {
                const doacao = resDoacao.rows[0];

                if (doacao.id_pet_criado) {
                    petCriadoId = doacao.id_pet_criado;
                } else {
                    const partesSaude = [];
                    if (doacao.cuidados) partesSaude.push(doacao.cuidados);

                    const vacinasTexto = (doacao.vacinas_tomadas || '').trim();
                    const temVacina = vacinasTexto && !['não informado', 'nenhuma informada', 'nenhuma'].includes(vacinasTexto.toLowerCase());
                    if (temVacina) {
                        partesSaude.push(`Vacinado (${vacinasTexto})`);
                    }

                    const condicaoSaude = partesSaude.length > 0
                        ? `${partesSaude.join('. ')}.`
                        : 'Sem informações de saúde registradas.';

                    const resPet = await client.query(
                        `INSERT INTO pet (id_ong, nome, especie, raca, sexo, idade_meses, porte, condicao_saude, descricao)
                         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
                         RETURNING id`,
                        [
                            req.ong.id,
                            doacao.nome_animal,
                            doacao.especie || 'Cachorro',
                            doacao.raca || 'SRD',
                            doacao.sexo || 'Não informado',
                            converterIdadeParaMeses(doacao.idade),
                            doacao.porte || 'Médio',
                            condicaoSaude,
                            doacao.descricao_adicional || 'Animal encaminhado para adoção responsável.'
                        ]
                    );

                    petCriadoId = resPet.rows[0].id;

                    const fotosDoacao = Array.isArray(doacao.fotos) ? doacao.fotos : [];
                    for (let i = 0; i < fotosDoacao.length; i += 1) {
                        await client.query(
                            `INSERT INTO foto_pet (id_pet, url_foto, foto_capa) VALUES ($1, $2, $3)`,
                            [petCriadoId, fotosDoacao[i], i === 0]
                        );
                    }

                    await client.query(
                        `UPDATE formulario_doacao SET id_pet_criado = $1 WHERE id = $2`,
                        [petCriadoId, doacao.id]
                    );
                }
            }
        }

        await client.query('COMMIT');

        const mensagem = petCriadoId
            ? 'Doação aprovada e animal publicado para adoção!'
            : `Solicitação atualizada para ${status}!`;

        res.status(200).json({
            mensagem,
            solicitacao: { ...solicitacao, id_pet_criado: petCriadoId },
            petCriadoId
        });
    } catch (erro) {
        await client.query('ROLLBACK');
        console.error('Erro Atualizar Status:', erro);
        res.status(500).json({ erro: 'Falha ao atualizar o status da solicitação.' });
    } finally {
        client.release();
    }
});

// 15. Rota Remover Pet (protegida: só a ONG dona remove)
app.delete('/api/pets/:id', autenticarOng, async (req, res) => {
    const petId = Number(req.params.id);
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const resFotos = await client.query(
            `SELECT fp.url_foto
             FROM foto_pet fp
             INNER JOIN pet p ON p.id = fp.id_pet
             WHERE p.id = $1 AND p.id_ong = $2`,
            [petId, req.ong.id]
        );

        const resDelete = await client.query(
            `DELETE FROM pet WHERE id = $1 AND id_ong = $2 RETURNING id, nome`,
            [petId, req.ong.id]
        );

        if (resDelete.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ erro: 'Animal não encontrado ou sem permissão para remover.' });
        }

        await client.query('COMMIT');

        for (const row of resFotos.rows) {
            const emUsoNaDoacao = await pool.query(
                `SELECT 1 FROM formulario_doacao WHERE fotos ? $1 LIMIT 1`,
                [row.url_foto]
            );
            if (emUsoNaDoacao.rows.length === 0) {
                await removerArquivoUpload(row.url_foto);
            }
        }

        res.status(200).json({
            mensagem: `${resDelete.rows[0].nome} foi removido(a) com sucesso!`,
            id: petId
        });
    } catch (erro) {
        await client.query('ROLLBACK');
        console.error('Erro Remover Pet:', erro);
        res.status(500).json({ erro: 'Falha ao remover o animal.' });
    } finally {
        client.release();
    }
});

// 16. Rota Remover Evento (protegida: só a ONG dona remove)
app.delete('/api/eventos/:id', autenticarOng, async (req, res) => {
    const eventoId = Number(req.params.id);
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const resDelete = await client.query(
            `DELETE FROM evento WHERE id = $1 AND id_ong = $2 RETURNING id, titulo_evento, id_endereco, url_imagem`,
            [eventoId, req.ong.id]
        );

        if (resDelete.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ erro: 'Evento não encontrado ou sem permissão para remover.' });
        }

        const { id_endereco, url_imagem } = resDelete.rows[0];
        if (id_endereco) {
            await client.query(`DELETE FROM endereco WHERE id = $1`, [id_endereco]);
        }

        await client.query('COMMIT');

        if (url_imagem) {
            await removerArquivoUpload(url_imagem);
        }

        res.status(200).json({
            mensagem: 'Evento removido com sucesso!',
            id: eventoId
        });
    } catch (erro) {
        await client.query('ROLLBACK');
        console.error('Erro Remover Evento:', erro);
        res.status(500).json({ erro: 'Falha ao remover o evento.' });
    } finally {
        client.release();
    }
});

// 17. Rota Remover Solicitação (protegida: só a ONG dona remove)
app.delete('/api/solicitacoes/:id', autenticarOng, async (req, res) => {
    const solicitacaoId = Number(req.params.id);
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const resFotos = await client.query(
            `SELECT fd.fotos
             FROM formulario_doacao fd
             INNER JOIN solicitacao s ON s.id = fd.id_solicitacao
             WHERE s.id = $1 AND s.id_ong = $2`,
            [solicitacaoId, req.ong.id]
        );

        const resDelete = await client.query(
            `DELETE FROM solicitacao WHERE id = $1 AND id_ong = $2 RETURNING id`,
            [solicitacaoId, req.ong.id]
        );

        if (resDelete.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ erro: 'Solicitação não encontrada ou sem permissão para remover.' });
        }

        await client.query('COMMIT');

        const fotosDoacao = Array.isArray(resFotos.rows[0]?.fotos) ? resFotos.rows[0].fotos : [];
        for (const urlFoto of fotosDoacao) {
            const emUsoNoPet = await pool.query(
                `SELECT 1 FROM foto_pet WHERE url_foto = $1 LIMIT 1`,
                [urlFoto]
            );
            if (emUsoNoPet.rows.length === 0) {
                await removerArquivoUpload(urlFoto);
            }
        }

        res.status(200).json({
            mensagem: 'Solicitação removida com sucesso!',
            id: solicitacaoId
        });
    } catch (erro) {
        await client.query('ROLLBACK');
        console.error('Erro Remover Solicitação:', erro);
        res.status(500).json({ erro: 'Falha ao remover a solicitação.' });
    } finally {
        client.release();
    }
});

// Tratamento centralizado de erros de upload (Multer)
app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({ erro: 'Arquivo muito grande. O limite é de 5 MB por imagem.' });
        }
        return res.status(400).json({ erro: `Erro no envio do arquivo: ${err.message}` });
    }
    if (err) {
        return res.status(400).json({ erro: err.message || 'Requisição inválida.' });
    }
    next();
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`Servidor rodando na porta ${PORT}`);
    if (!smtpConfigurado()) {
        console.warn('Aviso: SMTP não configurado. Formulários de adoção e doação não serão enviados por e-mail.');
    }
});