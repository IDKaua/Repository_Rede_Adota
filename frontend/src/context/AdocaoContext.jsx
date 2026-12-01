/* eslint-disable react-refresh/only-export-components */
import { createContext, useState, useEffect, useCallback } from "react";
import { toast } from "react-toastify";
import api, { urlMidia } from "../services/api";
import { assets, capasEvento } from "../assets/assets";

export const AdocaoContext = createContext();

const formatarData = (valor) => {
    if (!valor) return 'Data a definir';
    const [ano, mes, dia] = valor.split('-').map(Number);
    const data = new Date(ano, mes - 1, dia);
    const semana = data.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
    const mesCurto = data.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
    return `${semana.charAt(0).toUpperCase()}${semana.slice(1)}, ${String(dia).padStart(2, '0')} ${mesCurto}`;
};

const normalizarEvento = (linha) => {
    let sobre = linha.descricao || '';
    let { tipo, publico, destaque } = linha;

    const antigo = sobre.match(/^(.*?) \| Tipo: (.*?) \| Público: (.*?) \| Animais: (.*)$/s);
    if (!tipo && antigo) {
        [, sobre, tipo, publico, destaque] = antigo;
    }

    const horario = [linha.hora_inicio_texto, linha.hora_fim_texto].filter(Boolean).join('-');

    return {
        id: linha.id,
        id_ong: linha.id_ong,
        ong_nome: linha.ong_nome,
        tipo: tipo || 'Feiras de Adoção',
        titulo: linha.titulo_evento,
        data: formatarData(linha.data_iso),
        horario: horario || 'Horário a definir',
        local: linha.local_texto || 'Local não informado',
        descricao: sobre.length > 120 ? `${sobre.slice(0, 120).trim()}...` : sobre,
        sobre,
        destaque: destaque || '',
        publico: publico || 'Aberto ao público',
        inscricao: Boolean(publico) && publico !== 'Aberto ao público',
        imagem: linha.url_imagem ? urlMidia(linha.url_imagem) : (capasEvento[tipo] || assets.logo),
        requisitos: Array.isArray(linha.requisitos) ? linha.requisitos : [],
        detalhes: Array.isArray(linha.detalhes) ? linha.detalhes : [],
        observacoes: linha.observacoes || '',
    };
};

const AdocaoContextProvider = (props) => {
    const [menuAberto, setMenuAberto] = useState(false);
    const [tema, setTema] = useState(() => localStorage.getItem('tema') || 'light');

    useEffect(() => {
        document.documentElement.classList.toggle('dark', tema === 'dark');
        localStorage.setItem('tema', tema);
    }, [tema]);

    const alternarTema = () => {
        setTema((atual) => (atual === 'dark' ? 'light' : 'dark'));
    };

    const [pets, setPets] = useState([]);
    const [ongs, setListaOngs] = useState([]);
    const [eventos, setListaEventos] = useState([]);
    const [carregandoDados, setCarregandoDados] = useState(true);
    const [ongLogada, setOngLogada] = useState(null);

    useEffect(() => {
        const carregarDadosDoBanco = async () => {
            try {
                const [resPets, resOngs, resEventos] = await Promise.all([
                    api.get('/pets'),
                    api.get('/ongs'),
                    api.get('/eventos')
                ]);

                setPets(resPets.data);
                setListaOngs(resOngs.data);
                setListaEventos(resEventos.data.map(normalizarEvento));

                const ongSalva = localStorage.getItem('ong_logada');
                if (ongSalva) {
                    const parsed = JSON.parse(ongSalva);
                    const atualizada = resOngs.data.find((item) => item.id === parsed.id);
                    if (atualizada) {
                        const sincronizada = { ...parsed, foto_perfil: atualizada.foto_perfil, nome: atualizada.nome };
                        setOngLogada(sincronizada);
                        localStorage.setItem('ong_logada', JSON.stringify(sincronizada));
                    }
                }
            } catch (erro) {
                console.error("Erro ao conectar com o banco:", erro);
                toast.error("Falha ao carregar os dados do servidor.");
            } finally {
                setCarregandoDados(false);
            }
        };

        carregarDadosDoBanco();
    }, []);

    useEffect(() => {
        const token = localStorage.getItem('token');
        const ongSalva = localStorage.getItem('ong_logada');
        if (token && ongSalva) {
            try {
                setOngLogada(JSON.parse(ongSalva));
            } catch {
                localStorage.removeItem('token');
                localStorage.removeItem('ong_logada');
            }
        }
    }, []);

    const [busca, setBusca] = useState('');
    const [especie, setEspecie] = useState('Todos');
    const [porte, setPorte] = useState('Todos');
    const [sexo, setSexo] = useState('Todos');

    const limparFiltros = () => {
        setBusca('');
        setEspecie('Todos');
        setPorte('Todos');
        setSexo('Todos');
    };

    const filtrarPets = () => {
        const termo = busca.trim().toLowerCase();
        return pets.filter((pet) => {
            const nome = (pet.nome || '').toLowerCase();
            const raca = (pet.raca || '').toLowerCase();
            const cidade = (pet.ong_cidade || '').toLowerCase();

            const combinaBusca = termo === '' || nome.includes(termo) || raca.includes(termo) || cidade.includes(termo);
            const combinaEspecie = especie === 'Todos' || pet.especie === especie;
            const combinaPorte = porte === 'Todos' || pet.porte === porte;
            const combinaSexo = sexo === 'Todos' || pet.sexo === sexo;
            return combinaBusca && combinaEspecie && combinaPorte && combinaSexo;
        });
    };

    const enviarDoacao = async (ong, formulario, fotos = []) => {
        try {
            const dadosEnvio = new FormData();
            dadosEnvio.append('id_ong', ong.id);

            Object.entries(formulario).forEach(([campo, valor]) => {
                if (valor === undefined || valor === null) return;
                dadosEnvio.append(campo, Array.isArray(valor) ? JSON.stringify(valor) : valor);
            });

            fotos.forEach((foto) => dadosEnvio.append('fotos', foto));

            await api.post('/solicitacoes/doacao', dadosEnvio);
            toast.success(`Formulário de doação enviado para ${ong.nome}!`);
            return true;
        } catch (erro) {
            console.error('Erro ao enviar doação:', erro);
            toast.error(erro.response?.data?.erro || 'Erro ao enviar o formulário de doação.');
            return false;
        }
    };

    const enviarSolicitacao = async (pet, formulario) => {
        try {
            await api.post('/solicitacoes/adocao', { ...formulario, id_pet: pet.id, id_ong: pet.id_ong });
            toast.success(`Solicitação enviada para a ONG de ${pet.nome}!`);
            return true;
        } catch (erro) {
            console.error('Erro ao enviar solicitação:', erro);
            toast.error(erro.response?.data?.erro || 'Erro ao enviar a solicitação de adoção.');
            return false;
        }
    };

    const buscarSolicitacoesOng = useCallback(async (ongId) => {
        try {
            const resposta = await api.get(`/ongs/${ongId}/solicitacoes`);
            return resposta.data;
        } catch (erro) {
            console.error('Erro ao buscar solicitações:', erro);
            toast.error(erro.response?.data?.erro || 'Falha ao carregar as solicitações da ONG.');
            return [];
        }
    }, []);

    const atualizarStatusSolicitacao = useCallback(async (solicitacaoId, status) => {
        try {
            const resposta = await api.patch(`/solicitacoes/${solicitacaoId}/status`, { status });

            if (resposta.data.petCriadoId) {
                const resPets = await api.get('/pets');
                setPets(resPets.data);
            }

            toast.success(resposta.data.mensagem || `Status alterado para ${status}!`);
            return resposta.data.solicitacao;
        } catch (erro) {
            console.error('Erro ao atualizar status da solicitação:', erro);
            toast.error(erro.response?.data?.erro || 'Não foi possível atualizar o status.');
            return null;
        }
    }, []);

    const removerPet = useCallback(async (petId) => {
        try {
            const resposta = await api.delete(`/pets/${petId}`);
            setPets((anterior) => anterior.filter((item) => item.id !== petId));
            toast.success(resposta.data.mensagem || 'Animal removido com sucesso!');
            return true;
        } catch (erro) {
            console.error('Erro ao remover pet:', erro);
            toast.error(erro.response?.data?.erro || 'Não foi possível remover o animal.');
            return false;
        }
    }, []);

    const removerEvento = useCallback(async (eventoId) => {
        try {
            const resposta = await api.delete(`/eventos/${eventoId}`);
            setListaEventos((anterior) => anterior.filter((item) => item.id !== eventoId));
            toast.success(resposta.data.mensagem || 'Evento removido com sucesso!');
            return true;
        } catch (erro) {
            console.error('Erro ao remover evento:', erro);
            toast.error(erro.response?.data?.erro || 'Não foi possível remover o evento.');
            return false;
        }
    }, []);

    const removerSolicitacao = useCallback(async (solicitacaoId) => {
        try {
            const resposta = await api.delete(`/solicitacoes/${solicitacaoId}`);
            toast.success(resposta.data.mensagem || 'Solicitação removida com sucesso!');
            return true;
        } catch (erro) {
            console.error('Erro ao remover solicitação:', erro);
            toast.error(erro.response?.data?.erro || 'Não foi possível remover a solicitação.');
            return false;
        }
    }, []);

    const cadastrarPet = async (dadosPet, fotos) => {
        try {
            const formulario = new FormData();
            Object.entries(dadosPet).forEach(([campo, valor]) => formulario.append(campo, valor));
            fotos.forEach((foto) => formulario.append('fotos', foto));

            const resposta = await api.post('/pets', formulario);
            const resPets = await api.get('/pets');
            setPets(resPets.data);

            toast.success(`${dadosPet.nome} foi cadastrado(a) para adoção!`);
            return resposta.data.petId;
        } catch (erro) {
            console.error('Erro ao cadastrar pet:', erro);
            toast.error(erro.response?.data?.erro || 'Erro ao cadastrar o animal. Tente novamente.');
            return null;
        }
    };

    const criarEvento = async (dadosEvento, capa) => {
        try {
            const formulario = new FormData();
            Object.entries(dadosEvento).forEach(([campo, valor]) => {
                formulario.append(campo, Array.isArray(valor) ? JSON.stringify(valor) : valor);
            });
            if (capa) formulario.append('imagem', capa);

            const resposta = await api.post('/eventos', formulario);
            const resEventos = await api.get('/eventos');
            setListaEventos(resEventos.data.map(normalizarEvento));

            toast.success('Evento publicado na agenda!');
            return { id: resposta.data.eventoId };
        } catch (erro) {
            console.error('Erro ao criar evento:', erro);
            toast.error(erro.response?.data?.erro || 'Erro ao publicar o evento. Tente novamente.');
            return null;
        }
    };

    const buscarOng = (ongId) => ongs.find((item) => item.id === Number(ongId));

    const recarregarOngs = useCallback(async () => {
        try {
            const resOngs = await api.get('/ongs');
            setListaOngs(resOngs.data);
        } catch (erro) {
            console.error('Erro ao recarregar ONGs:', erro);
        }
    }, []);

    const atualizarOng = async (ongId, novosDados) => {
        try {
            const resposta = await api.put(`/ongs/${ongId}`, novosDados);

            setListaOngs((anterior) => anterior.map((item) => item.id === ongId ? { ...item, ...resposta.data.ong } : item));

            if (ongLogada && ongLogada.id === ongId) {
                const ongAtualizada = { ...ongLogada, ...resposta.data.ong };
                setOngLogada(ongAtualizada);
                localStorage.setItem('ong_logada', JSON.stringify(ongAtualizada));
            }

            toast.success(resposta.data.mensagem || 'Perfil da ONG atualizado!');
            return true;
        } catch (erro) {
            console.error('Erro ao atualizar ONG:', erro);
            toast.error(erro.response?.data?.erro || 'Erro ao atualizar o perfil. Tente novamente.');
            return false;
        }
    };

    const atualizarFotoOng = async (ongId, arquivo) => {
        try {
            const formulario = new FormData();
            formulario.append('foto', arquivo);

            const resposta = await api.put(`/ongs/${ongId}/foto`, formulario);

            const novaFoto = resposta.data.foto_perfil;
            setListaOngs((anterior) => anterior.map((item) => item.id === ongId ? { ...item, foto_perfil: novaFoto } : item));

            if (ongLogada && ongLogada.id === ongId) {
                const ongAtualizada = { ...ongLogada, foto_perfil: novaFoto };
                setOngLogada(ongAtualizada);
                localStorage.setItem('ong_logada', JSON.stringify(ongAtualizada));
            }

            toast.success(resposta.data.mensagem || 'Foto de perfil atualizada!');
            return novaFoto;
        } catch (erro) {
            console.error('Erro ao atualizar foto da ONG:', erro);
            toast.error(erro.response?.data?.erro || 'Erro ao atualizar a foto de perfil.');
            return null;
        }
    };

    const entrarComoOng = (dadosDaOng) => {
        setOngLogada(dadosDaOng);
        localStorage.setItem('ong_logada', JSON.stringify(dadosDaOng));
    };

    const sairDaConta = () => {
        setOngLogada(null);
        localStorage.removeItem('token');
        localStorage.removeItem('ong_logada');
        toast.info('Você saiu da conta.');
    };

    const value = {
        pets, ongs, eventos, criarEvento, cadastrarPet,
        removerPet, removerEvento, removerSolicitacao,
        menuAberto, setMenuAberto, tema, alternarTema,
        busca, setBusca, especie, setEspecie, porte, setPorte, sexo, setSexo,
        limparFiltros, filtrarPets, enviarDoacao, enviarSolicitacao,
        buscarSolicitacoesOng, atualizarStatusSolicitacao,
        buscarOng, recarregarOngs, atualizarOng, atualizarFotoOng,
        ongLogada, entrarComoOng, sairDaConta, carregandoDados
    };

    return (
        <AdocaoContext.Provider value={value}>
            {props.children}
        </AdocaoContext.Provider>
    );
};

export default AdocaoContextProvider;