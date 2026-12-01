import React, { useContext, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  FaAngleLeft, FaAngleRight, FaArrowLeft, FaArrowRight, FaCamera, FaCheck,
  FaCircleCheck, FaClock, FaEnvelope, FaFacebook, FaFileLines, FaGlobe,
  FaHandHoldingHeart, FaHeart, FaHouse, FaInstagram, FaLocationDot, FaPaw,
  FaPencil, FaPhone, FaPlus, FaQrcode, FaShieldHalved, FaSyringe, FaTrash,
  FaWhatsapp, FaXmark,
} from 'react-icons/fa6'
import { toast } from 'react-toastify'
import { AdocaoContext } from '../context/AdocaoContext'
import PetCard from '../components/PetCard'
import EventoCard from '../components/EventoCard'
import AvatarOng from '../components/AvatarOng'
import { urlMidia } from '../services/api'
import { formatarCnpj, whatsappNumero, whatsappOng } from '../utils/ong'

const formatarDataHora = (valor) => {
  if (!valor) return '';
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return '';
  return data.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const estiloStatus = (status) => {
  if (status === 'Aprovado') return 'bg-aprovado/15 text-aprovado border-aprovado/30';
  if (status === 'Recusado') return 'bg-recusado/15 text-recusado border-recusado/30';
  return 'bg-solicitado/15 text-solicitado border-solicitado/30';
};

const linkWhatsappSolicitante = (solicitacao, nomeOng) => {
  const numero = whatsappNumero(solicitacao.telefone);
  if (!numero) return null;
  const assunto = solicitacao.tipo === 'Adoção'
    ? `sua solicitação de adoção${solicitacao.pet_nome ? ` do(a) ${solicitacao.pet_nome}` : ''}`
    : `seu formulário de doação${solicitacao.nome_animal ? ` do(a) ${solicitacao.nome_animal}` : ''}`;
  const texto = `Olá, ${solicitacao.nome_completo}! Somos da ${nomeOng} (Rede ADota) e estamos entrando em contato sobre ${assunto}.`;
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
};

const Campo = ({ id, rotulo, textarea, className = '', ...props }) => (
  <div className={className}>
    <label htmlFor={id} className='block text-xs font-medium text-muted mb-1.5'>{rotulo}</label>
    {textarea
      ? <textarea id={id} rows={4} className='w-full bg-white border border-line focus:border-forest-500 rounded-lg px-4 py-3 text-sm outline-none transition-colors' {...props} />
      : <input id={id} className='w-full bg-white border border-line focus:border-forest-500 rounded-lg px-4 py-3 text-sm outline-none transition-colors' {...props} />}
  </div>
)

const DadoFormulario = ({ rotulo, valor, className = '' }) => (
  <div className={className}>
    <p className='text-[10px] font-bold tracking-wider uppercase text-muted'>{rotulo}</p>
    <p className='text-sm text-forest-800 mt-0.5 whitespace-pre-wrap'>{valor || 'Não informado'}</p>
  </div>
)

const ItemCheck = ({ rotulo, ok }) => (
  <span className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border ${ok ? 'bg-aprovado/10 border-aprovado/30 text-forest-800 font-medium' : 'bg-surface border-line text-muted'}`}>
    <span className={`w-3.5 h-3.5 rounded-full flex items-center justify-center text-[8px] text-white ${ok ? 'bg-aprovado' : 'bg-muted/40'}`}>
      {ok ? <FaCheck /> : <FaXmark />}
    </span>
    {rotulo}
  </span>
)

const Ong = () => {
  const { ongId } = useParams();
  const navigate = useNavigate();
  const {
    pets, eventos, buscarOng, atualizarOng, atualizarFotoOng, ongLogada,
    buscarSolicitacoesOng, atualizarStatusSolicitacao,
    removerPet, removerEvento, removerSolicitacao,
  } = useContext(AdocaoContext);

  const inputFotoRef = useRef(null);
  const carrosselRef = useRef(null);
  const [enviandoFoto, setEnviandoFoto] = useState(false);

  const rolarCarrossel = (direcao) => {
    carrosselRef.current?.scrollBy({ left: direcao * 280, behavior: 'smooth' });
  };

  const ong = buscarOng(Number(ongId));
  const ehDona = Boolean(ong && ongLogada && ongLogada.id === ong.id);

  const [visao, setVisao] = useState({ ongId: null, aba: 'Sobre', editando: false });
  const [rascunho, setRascunho] = useState(null);
  const [salvandoPerfil, setSalvandoPerfil] = useState(false);

  const [solicitacoes, setSolicitacoes] = useState([]);
  const [carregandoSolicitacoes, setCarregandoSolicitacoes] = useState(false);
  const [filtroTipo, setFiltroTipo] = useState('Todos');
  const [filtroStatus, setFiltroStatus] = useState('Todos');
  const [atualizandoId, setAtualizandoId] = useState(null);

  const [confirmandoChave, setConfirmandoChave] = useState(null);
  const [removendoChave, setRemovendoChave] = useState(null);

  const mesmaOng = visao.ongId === ongId;
  const abaSalva = mesmaOng ? visao.aba : 'Sobre';
  const aba = (!ehDona && abaSalva === 'Solicitações') ? 'Sobre' : abaSalva;
  const editando = mesmaOng ? visao.editando : false;

  const setAba = (nova) => {
    setConfirmandoChave(null);
    setVisao({ ongId, aba: nova, editando: false });
  };
  const setEditando = (valor) => setVisao({ ongId, aba: 'Sobre', editando: valor });

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [ongId]);

  const carregarSolicitacoes = async () => {
    if (!ehDona || !ong?.id) return;
    setCarregandoSolicitacoes(true);
    const lista = await buscarSolicitacoesOng(ong.id);
    setSolicitacoes(lista);
    setCarregandoSolicitacoes(false);
  };

  useEffect(() => {
    if (!ehDona || !ong?.id) {
      setSolicitacoes([]);
      return;
    }

    let ativo = true;
    const buscar = async () => {
      setCarregandoSolicitacoes(true);
      const lista = await buscarSolicitacoesOng(ong.id);
      if (ativo) {
        setSolicitacoes(lista);
        setCarregandoSolicitacoes(false);
      }
    };

    buscar();
    return () => { ativo = false; };
  }, [ehDona, ong?.id, buscarSolicitacoesOng]);

  if (!ong) {
    return (
      <div className='px-4 sm:px-6 lg:px-8 py-16 text-center'>
        <p className='text-sm text-muted'>ONG não encontrada ou a carregar dados.</p>
        <Link to='/ongs' className='inline-block mt-4 text-sm font-medium text-brand-600 hover:text-brand-700'>
          Voltar para a lista de ONGs
        </Link>
      </div>
    )
  }

  const abas = ehDona
    ? ['Sobre', 'Animais', 'Eventos', 'Solicitações']
    : ['Sobre', 'Animais', 'Eventos'];

  const animaisDaOng = pets.filter((pet) => pet.id_ong === ong.id);
  const eventosDaOng = eventos.filter((evento) => evento.id_ong === ong.id);
  const pendentes = solicitacoes.filter((item) => item.status === 'Solicitado').length;

  const solicitacoesFiltradas = solicitacoes.filter((item) => {
    const combinaTipo = filtroTipo === 'Todos' || item.tipo === filtroTipo;
    const combinaStatus = filtroStatus === 'Todos' || item.status === filtroStatus;
    return combinaTipo && combinaStatus;
  });

  const responderSolicitacao = async (solicitacaoId, novoStatus) => {
    setAtualizandoId(solicitacaoId);
    const atualizada = await atualizarStatusSolicitacao(solicitacaoId, novoStatus);
    if (atualizada) {
      setSolicitacoes((anterior) =>
        anterior.map((item) =>
          item.id === solicitacaoId
            ? {
                ...item,
                status: atualizada.status,
                id_pet_criado: atualizada.id_pet_criado ?? item.id_pet_criado,
              }
            : item
        )
      );
    }
    setAtualizandoId(null);
  };

  const confirmarRemocaoPet = async (petId) => {
    const chave = `pet-${petId}`;
    setRemovendoChave(chave);
    const ok = await removerPet(petId);
    if (ok) {
      setSolicitacoes((anterior) =>
        anterior.map((item) => ({
          ...item,
          id_pet: item.id_pet === petId ? null : item.id_pet,
          id_pet_criado: item.id_pet_criado === petId ? null : item.id_pet_criado,
        }))
      );
      setConfirmandoChave(null);
    }
    setRemovendoChave(null);
  };

  const confirmarRemocaoEvento = async (eventoId) => {
    const chave = `evento-${eventoId}`;
    setRemovendoChave(chave);
    const ok = await removerEvento(eventoId);
    if (ok) setConfirmandoChave(null);
    setRemovendoChave(null);
  };

  const confirmarRemocaoSolicitacao = async (solicitacaoId) => {
    const chave = `solicitacao-${solicitacaoId}`;
    setRemovendoChave(chave);
    const ok = await removerSolicitacao(solicitacaoId);
    if (ok) {
      setSolicitacoes((anterior) => anterior.filter((item) => item.id !== solicitacaoId));
      setConfirmandoChave(null);
    }
    setRemovendoChave(null);
  };

  const atuacao = ong.atuacao || ['Proteção Animal', 'Resgate'];

  const abrirEdicao = () => {
    setRascunho({
      descricao: ong.descricao || '',
      telefone: ong.telefone || '',
      email: ong.email || '',
      logradouro: ong.logradouro || '',
      numero: ong.numero || '',
      complemento: ong.complemento || '',
      bairro: ong.bairro || '',
      cidade: ong.cidade || '',
      responsavel: ong.responsavel || '',
      instagram: ong.instagram || '',
      facebook: ong.facebook || '',
      site: ong.site || '',
    });
    setAba('Sobre');
    setEditando(true);
  };

  const salvar = async (e) => {
    e.preventDefault();
    setSalvandoPerfil(true);
    const ok = await atualizarOng(ong.id, rascunho);
    setSalvandoPerfil(false);
    if (ok) setEditando(false);
  };

  const aoSelecionarFoto = async (e) => {
    const arquivo = e.target.files?.[0];
    e.target.value = '';
    if (!arquivo) return;
    if (!arquivo.type.startsWith('image/')) {
      toast.error('Selecione um arquivo de imagem válido.');
      return;
    }
    if (arquivo.size > 5 * 1024 * 1024) {
      toast.error('A imagem deve ter no máximo 5MB.');
      return;
    }
    setEnviandoFoto(true);
    await atualizarFotoOng(ong.id, arquivo);
    setEnviandoFoto(false);
  };

  const numeroWhats = whatsappOng(ong);

  return (
    <div className='px-4 sm:px-6 lg:px-8 py-6 max-w-7xl mx-auto'>

      <Link to='/ongs' className='inline-flex items-center gap-2 text-sm text-muted hover:text-ink mb-5'>
        <FaArrowLeft className='text-xs' /> Voltar para as ONGs
      </Link>

      {/* Cabeçalho */}
      <div className='bg-white border border-line rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center gap-5'>

        <div className='relative shrink-0 w-20 h-20'>
          <AvatarOng ong={ong} className='w-20 h-20 rounded-xl text-2xl shadow-sm' />
          {ehDona && (
            <>
              <input
                ref={inputFotoRef}
                type='file'
                accept='image/*'
                onChange={aoSelecionarFoto}
                className='hidden'
              />
              <button
                type='button'
                disabled={enviandoFoto}
                onClick={() => inputFotoRef.current?.click()}
                title='Alterar foto de perfil'
                aria-label='Alterar foto de perfil'
                className='absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-full bg-brand-500 hover:bg-brand-600 disabled:opacity-60 text-white border-2 border-white flex items-center justify-center shadow-sm transition-colors cursor-pointer'
              >
                <FaCamera className='text-xs' />
              </button>
            </>
          )}
        </div>

        <div className='flex-1 min-w-0'>
          <div className='flex flex-wrap items-center gap-3'>
            <h1 className='font-display text-2xl sm:text-3xl font-bold text-forest-800'>{ong.nome}</h1>

            <span className='flex items-center gap-1.5 bg-forest-50 text-forest-700 text-[11px] font-semibold px-2.5 py-1 rounded-full border border-forest-100'>
              <FaCircleCheck className='text-aprovado' /> ONG verificada
            </span>
          </div>

          <p className='text-sm text-muted leading-relaxed mt-2 max-w-3xl line-clamp-2'>
            {ong.descricao || 'Instituição de proteção e bem-estar animal parceira da Rede ADota.'}
          </p>

          <div className='flex flex-wrap items-center gap-x-5 gap-y-2 mt-3 text-xs text-muted'>
            <span className='flex items-center gap-1.5'><FaLocationDot className='text-brand-500' /> {ong.cidade || 'Local não informado'}</span>
            <span className='flex items-center gap-1.5'><FaPhone className='text-brand-500' /> {ong.telefone || 'Não informado'}</span>
            <span className='flex items-center gap-1.5'><FaEnvelope className='text-brand-500' /> {ong.email}</span>
          </div>
        </div>

        {ehDona ? (
          <button
            onClick={abrirEdicao}
            className='flex items-center justify-center gap-2 bg-brand-500 hover:bg-brand-600 text-white text-sm font-medium px-5 py-2.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap shadow-sm'
          >
            <FaPencil className='text-xs' /> Editar perfil
          </button>
        ) : numeroWhats ? (
          <a
            href={`https://wa.me/${numeroWhats}?text=${encodeURIComponent(`Olá, ${ong.nome}! Vi o perfil de vocês na Rede ADota.`)}`}
            target='_blank'
            rel='noreferrer'
            className='flex items-center justify-center gap-2 border border-line hover:border-brand-500 text-sm font-medium px-5 py-2.5 rounded-lg transition-colors whitespace-nowrap bg-surface'
          >
            <FaWhatsapp className='text-forest-700 text-lg' /> Ver no WhatsApp
          </a>
        ) : null}
      </div>

      {/* Abas */}
      <div className='flex items-center gap-6 border-b border-line mt-6 mb-6 overflow-x-auto'>
        {abas.map((item) => (
          <button
            key={item}
            onClick={() => setAba(item)}
            className={`flex items-center gap-2 pb-3 text-sm transition-colors cursor-pointer whitespace-nowrap ${aba === item ? 'text-forest-800 font-medium border-b-2 border-brand-500' : 'text-muted hover:text-ink'}`}
          >
            {item}
            {item === 'Animais' && <span className='bg-brand-50 text-brand-600 text-[10px] font-semibold px-1.5 py-0.5 rounded'>{animaisDaOng.length}</span>}
            {item === 'Eventos' && <span className='bg-brand-50 text-brand-600 text-[10px] font-semibold px-1.5 py-0.5 rounded'>{eventosDaOng.length}</span>}
            {item === 'Solicitações' && (
              <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${pendentes > 0 ? 'bg-brand-500 text-white' : 'bg-brand-50 text-brand-600'}`}>
                {pendentes > 0 ? `${pendentes} nova${pendentes > 1 ? 's' : ''}` : solicitacoes.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* SOBRE */}
      {aba === 'Sobre' && (
        <div className='grid grid-cols-1 lg:grid-cols-3 gap-5'>

          <div className='lg:col-span-2 flex flex-col gap-5'>

            {editando ? (
              <form onSubmit={salvar} className='bg-white border border-line rounded-xl p-5 shadow-sm'>
                <p className='font-display font-semibold text-forest-800 mb-4'>Editar informações</p>

                <div className='flex flex-col gap-4'>
                  <Campo
                    id='descricao' rotulo='SOBRE A ONG' textarea
                    value={rascunho.descricao}
                    onChange={(e) => setRascunho({ ...rascunho, descricao: e.target.value })}
                  />

                  <div className='grid grid-cols-1 sm:grid-cols-2 gap-4'>
                    <Campo
                      id='telefone' rotulo='TELEFONE' value={rascunho.telefone}
                      onChange={(e) => setRascunho({ ...rascunho, telefone: e.target.value })}
                    />
                    <Campo
                      id='email' rotulo='E-MAIL' type='email' value={rascunho.email}
                      onChange={(e) => setRascunho({ ...rascunho, email: e.target.value })}
                    />
                  </div>

                  <div className='grid grid-cols-1 sm:grid-cols-3 gap-4'>
                    <Campo
                      className='sm:col-span-2'
                      id='logradouro' rotulo='RUA / LOGRADOURO' value={rascunho.logradouro}
                      onChange={(e) => setRascunho({ ...rascunho, logradouro: e.target.value })}
                    />
                    <Campo
                      id='numero' rotulo='NÚMERO' value={rascunho.numero}
                      onChange={(e) => setRascunho({ ...rascunho, numero: e.target.value })}
                    />
                  </div>

                  <div className='grid grid-cols-1 sm:grid-cols-3 gap-4'>
                    <Campo
                      id='bairro' rotulo='BAIRRO' value={rascunho.bairro}
                      onChange={(e) => setRascunho({ ...rascunho, bairro: e.target.value })}
                    />
                    <Campo
                      id='cidade' rotulo='CIDADE - UF' placeholder='Ex: Maceió - AL' value={rascunho.cidade}
                      onChange={(e) => setRascunho({ ...rascunho, cidade: e.target.value })}
                    />
                    <Campo
                      id='complemento' rotulo='COMPLEMENTO' value={rascunho.complemento}
                      onChange={(e) => setRascunho({ ...rascunho, complemento: e.target.value })}
                    />
                  </div>

                  <Campo
                    id='responsavel' rotulo='RESPONSÁVEL' value={rascunho.responsavel}
                    onChange={(e) => setRascunho({ ...rascunho, responsavel: e.target.value })}
                  />

                  <div className='grid grid-cols-1 sm:grid-cols-3 gap-4'>
                    <Campo
                      id='instagram' rotulo='INSTAGRAM' placeholder='@usuario' value={rascunho.instagram}
                      onChange={(e) => setRascunho({ ...rascunho, instagram: e.target.value })}
                    />
                    <Campo
                      id='facebook' rotulo='FACEBOOK' placeholder='/pagina' value={rascunho.facebook}
                      onChange={(e) => setRascunho({ ...rascunho, facebook: e.target.value })}
                    />
                    <Campo
                      id='site' rotulo='SITE' placeholder='www.site.com' value={rascunho.site}
                      onChange={(e) => setRascunho({ ...rascunho, site: e.target.value })}
                    />
                  </div>
                </div>

                <div className='flex items-center justify-end gap-3 mt-6 pt-4 border-t border-line'>
                  <button
                    type='button'
                    onClick={() => setEditando(false)}
                    className='border border-line hover:border-brand-500 text-sm font-medium px-5 py-2.5 rounded-lg transition-colors cursor-pointer bg-surface'
                  >
                    Cancelar
                  </button>
                  <button
                    type='submit'
                    disabled={salvandoPerfil}
                    className='bg-brand-500 hover:bg-brand-600 disabled:opacity-60 text-white text-sm font-medium px-5 py-2.5 rounded-lg transition-colors cursor-pointer shadow-sm'
                  >
                    {salvandoPerfil ? 'Salvando...' : 'Salvar alterações'}
                  </button>
                </div>
              </form>
            ) : (
              <div className='bg-white border border-line rounded-xl p-5 shadow-sm'>
                <div className='flex items-center gap-2 mb-4'>
                  <FaPaw className='text-brand-500 text-sm' />
                  <p className='font-display font-semibold text-forest-800 text-lg'>Sobre a ONG</p>
                </div>

                <p className='text-sm text-muted leading-relaxed whitespace-pre-wrap'>{ong.descricao || 'Nenhuma descrição fornecida.'}</p>

                <div className='flex flex-wrap gap-x-6 gap-y-3 mt-6 pt-5 border-t border-line'>
                  {atuacao.map((item) => (
                    <span key={item} className='flex items-center gap-2 text-sm font-medium text-ink bg-surface px-3 py-1.5 rounded-lg border border-line'>
                      <span className='w-2 h-2 rounded-full bg-brand-500'></span>
                      {item}
                    </span>
                  ))}
                </div>

                {(ong.instagram || ong.facebook || ong.site) && (
                  <div className='bg-surface border border-line rounded-xl p-4 mt-6'>
                    <p className='text-sm font-medium text-forest-800 mb-3'>Nossas redes</p>
                    <div className='flex flex-col sm:flex-row gap-4 sm:gap-6 text-sm text-muted'>
                      {ong.instagram && <span className='flex items-center gap-2'><FaInstagram className='text-brand-500 text-lg' /> {ong.instagram}</span>}
                      {ong.facebook && <span className='flex items-center gap-2'><FaFacebook className='text-brand-500 text-lg' /> {ong.facebook}</span>}
                      {ong.site && <span className='flex items-center gap-2'><FaGlobe className='text-brand-500 text-lg' /> {ong.site}</span>}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Carrossel de animais da ONG */}
            <div className='bg-white border border-line rounded-xl p-5 shadow-sm'>
              <div className='flex items-start justify-between gap-3 mb-4'>
                <div>
                  <h2 className='font-display text-lg font-bold text-forest-800'>Animais</h2>
                  <p className='text-xs text-muted mt-0.5'>Animais cadastrados por esta ONG.</p>
                </div>

                <div className='flex items-center gap-2'>
                  {animaisDaOng.length > 0 && (
                    <>
                      <button
                        type='button'
                        onClick={() => rolarCarrossel(-1)}
                        aria-label='Anterior'
                        className='w-8 h-8 rounded-lg border border-line hover:border-brand-500 text-forest-800 flex items-center justify-center transition-colors cursor-pointer bg-surface'
                      >
                        <FaAngleLeft className='text-xs' />
                      </button>
                      <button
                        type='button'
                        onClick={() => rolarCarrossel(1)}
                        aria-label='Próximo'
                        className='w-8 h-8 rounded-lg border border-line hover:border-brand-500 text-forest-800 flex items-center justify-center transition-colors cursor-pointer bg-surface'
                      >
                        <FaAngleRight className='text-xs' />
                      </button>
                      <button
                        type='button'
                        onClick={() => setAba('Animais')}
                        className='flex items-center gap-2 bg-brand-500 hover:bg-brand-600 text-white text-xs sm:text-sm font-medium px-3.5 py-2 rounded-lg transition-colors whitespace-nowrap cursor-pointer'
                      >
                        Ver todos <FaArrowRight className='text-xs' />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {animaisDaOng.length === 0 ? (
                <div className='border border-dashed border-line rounded-xl py-8 px-4 flex flex-col items-center justify-center text-center bg-surface/50'>
                  <FaPaw className='text-line text-2xl mb-2' />
                  <p className='text-sm text-forest-800 font-medium'>Nenhum animal cadastrado ainda</p>
                  {ehDona && (
                    <button
                      type='button'
                      onClick={() => navigate('/animais/novo')}
                      className='mt-3 flex items-center gap-2 bg-brand-500 hover:bg-brand-600 text-white text-xs font-medium px-4 py-2 rounded-lg transition-colors cursor-pointer'
                    >
                      <FaPlus className='text-[10px]' /> Cadastrar animal
                    </button>
                  )}
                </div>
              ) : (
                <div ref={carrosselRef} className='flex gap-4 overflow-x-auto scroll-smooth pb-2'>
                  {animaisDaOng.map((pet) => (
                    <div key={pet.id} className='w-52 sm:w-56 shrink-0'>
                      <PetCard pet={pet} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Chamada para adotar e doar (apenas para visitantes) */}
            {!ongLogada && (
              <div className='bg-white border border-line rounded-xl p-5 shadow-sm'>
                <div className='flex items-center gap-3'>
                  <div className='bg-brand-50 w-12 h-12 rounded-full flex items-center justify-center'>
                    <FaHeart className='text-brand-500 text-xl' />
                  </div>
                  <div>
                    <p className='font-display text-xl font-bold text-forest-800'>Juntos por eles</p>
                    <p className='text-sm text-muted'>Aqui você encontra, adota, apoia e faz a diferença.</p>
                  </div>
                </div>

                <div className='grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6'>
                  <div className='bg-forest-50 border border-forest-100 rounded-xl p-5 flex flex-col'>
                    <p className='font-display text-lg font-bold text-forest-800'>Adotar</p>
                    <p className='text-sm text-forest-700/80 mt-1 mb-4 flex-1'>Encontre seu novo amigo e dê um lar cheio de amor.</p>
                    <button
                      onClick={() => setAba('Animais')}
                      className='flex items-center justify-center gap-2 bg-brand-500 hover:bg-brand-600 text-white text-sm font-medium px-4 py-2.5 rounded-lg transition-colors cursor-pointer w-full'
                    >
                      Ver animais <FaArrowRight className='text-xs' />
                    </button>
                  </div>

                  <div className='bg-brand-50 border border-brand-100 rounded-xl p-5 flex flex-col'>
                    <p className='font-display text-lg font-bold text-forest-800'>Doar animal</p>
                    <p className='text-sm text-forest-700/80 mt-1 mb-4 flex-1'>Precisa encaminhar um animal? Avaliamos cada pedido.</p>
                    <button
                      onClick={() => navigate(`/ongs/${ong.id}/doar`)}
                      className='flex items-center justify-center gap-2 bg-white border border-brand-200 text-brand-600 hover:border-brand-500 text-sm font-medium px-4 py-2.5 rounded-lg transition-colors cursor-pointer w-full'
                    >
                      <FaFileLines className='text-xs' /> Formulário
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Coluna lateral */}
          <div className='flex flex-col gap-5'>

            <div className='bg-forest-800 text-white rounded-xl p-6 shadow-sm relative overflow-hidden'>
              <div className='relative z-10'>
                <p className='font-display font-bold text-lg'>Apoie nosso trabalho</p>
                <p className='text-xs text-white/80 mt-1 leading-relaxed'>
                  Faça uma doação e contribua para continuarmos salvando vidas.
                </p>

                <div className='bg-white/10 border border-white/20 rounded-lg p-6 mt-5 flex flex-col items-center backdrop-blur-sm'>
                  <FaQrcode className='text-white/60 text-5xl mb-3' />
                  <p className='text-[11px] text-white/80 text-center'>
                    Chave Pix em breve.
                  </p>
                </div>
              </div>
            </div>

            <div className='bg-white border border-line rounded-xl p-5 shadow-sm'>
              <div className='flex items-center gap-2 mb-5'>
                <FaShieldHalved className='text-brand-500 text-sm' />
                <p className='font-display font-semibold text-forest-800'>Dados Institucionais</p>
              </div>

              <div className='flex flex-col gap-4 text-sm'>
                <div>
                  <p className='text-[10px] text-muted font-bold tracking-wider uppercase mb-0.5'>Instituição</p>
                  <p className='text-forest-800 font-medium'>{ong.nome}</p>
                </div>
                <div>
                  <p className='text-[10px] text-muted font-bold tracking-wider uppercase mb-0.5'>CNPJ</p>
                  <p className='text-forest-800 font-medium'>{formatarCnpj(ong.cnpj)}</p>
                </div>
                {ong.responsavel && (
                  <div>
                    <p className='text-[10px] text-muted font-bold tracking-wider uppercase mb-0.5'>Responsável</p>
                    <p className='text-forest-800 font-medium'>{ong.responsavel}</p>
                  </div>
                )}
                <div>
                  <p className='text-[10px] text-muted font-bold tracking-wider uppercase mb-0.5'>Endereço Registrado</p>
                  <p className='text-forest-800 font-medium'>
                    {ong.logradouro || 'Rua não informada'}, {ong.numero || 'S/N'}
                    {ong.complemento ? ` (${ong.complemento})` : ''}
                    {ong.bairro ? ` - ${ong.bairro}` : ''}
                  </p>
                  <p className='text-forest-800 font-medium'>{ong.cidade || 'Local não informado'}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ANIMAIS */}
      {aba === 'Animais' && (
        <div>
          <div className='flex flex-wrap items-center justify-between gap-3 mb-6 bg-surface border border-line rounded-xl p-4'>
            <p className='text-sm text-forest-800 font-medium'>
              <span className='text-brand-600 font-bold'>{animaisDaOng.length}</span> {animaisDaOng.length === 1 ? 'animal disponível' : 'animais disponíveis'} nesta ONG
            </p>

            {ehDona && (
              <button
                onClick={() => navigate('/animais/novo')}
                className='flex items-center gap-2 bg-brand-500 hover:bg-brand-600 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors cursor-pointer shadow-sm'
              >
                <FaPlus className='text-xs' /> Cadastrar animal
              </button>
            )}
          </div>

          {animaisDaOng.length === 0 ? (
            <div className='bg-white border border-dashed border-line rounded-2xl py-16 flex flex-col items-center justify-center text-center'>
              <FaPaw className='text-line text-4xl mb-3' />
              <p className='text-forest-800 font-medium'>Nenhum animal disponível</p>
              <p className='text-sm text-muted mt-1'>Esta ONG ainda não cadastrou animais para adoção.</p>
            </div>
          ) : (
            <div className='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5'>
              {animaisDaOng.map((pet) => {
                const chave = `pet-${pet.id}`;
                const confirmando = confirmandoChave === chave;
                const removendo = removendoChave === chave;

                return (
                  <div key={pet.id} className='flex flex-col gap-2'>
                    <PetCard pet={pet} />

                    {ehDona && (
                      confirmando ? (
                        <div className='bg-white border border-recusado/40 rounded-lg p-2 flex items-center justify-between gap-2'>
                          <span className='text-[11px] font-medium text-recusado pl-1'>Remover?</span>
                          <div className='flex items-center gap-1.5'>
                            <button
                              type='button'
                              disabled={removendo}
                              onClick={() => confirmarRemocaoPet(pet.id)}
                              className='bg-recusado hover:opacity-90 disabled:opacity-50 text-white text-[11px] font-medium px-2.5 py-1 rounded cursor-pointer'
                            >
                              {removendo ? 'Removendo...' : 'Sim'}
                            </button>
                            <button
                              type='button'
                              disabled={removendo}
                              onClick={() => setConfirmandoChave(null)}
                              className='border border-line text-[11px] font-medium text-muted hover:text-ink px-2.5 py-1 rounded cursor-pointer'
                            >
                              Não
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type='button'
                          onClick={() => setConfirmandoChave(chave)}
                          className='w-full inline-flex items-center justify-center gap-1.5 bg-white border border-line hover:border-recusado text-muted hover:text-recusado text-xs font-medium py-2 rounded-lg transition-colors cursor-pointer'
                        >
                          <FaTrash className='text-[10px]' /> Remover animal
                        </button>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* EVENTOS */}
      {aba === 'Eventos' && (
        <div>
          <div className='flex flex-wrap items-center justify-between gap-3 mb-6 bg-surface border border-line rounded-xl p-4'>
            <p className='text-sm text-forest-800 font-medium'>
              <span className='text-brand-600 font-bold'>{eventosDaOng.length}</span> {eventosDaOng.length === 1 ? 'evento organizado' : 'eventos organizados'} por esta ONG
            </p>

            {ehDona && (
              <button
                onClick={() => navigate('/eventos/novo')}
                className='flex items-center gap-2 bg-brand-500 hover:bg-brand-600 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors cursor-pointer shadow-sm'
              >
                <FaPlus className='text-xs' /> Criar evento
              </button>
            )}
          </div>

          {eventosDaOng.length === 0 ? (
            <div className='bg-white border border-dashed border-line rounded-2xl py-16 flex flex-col items-center justify-center text-center'>
              <div className='bg-surface w-12 h-12 rounded-full flex items-center justify-center mb-3'>
                <FaQrcode className='text-muted text-xl' />
              </div>
              <p className='text-forest-800 font-medium'>Nenhum evento agendado</p>
              <p className='text-sm text-muted mt-1'>A ONG não possui campanhas ou eventos ativos no momento.</p>
            </div>
          ) : (
            <div className='grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5'>
              {eventosDaOng.map((evento) => {
                const chave = `evento-${evento.id}`;
                const confirmando = confirmandoChave === chave;
                const removendo = removendoChave === chave;

                return (
                  <div key={evento.id} className='flex flex-col gap-2'>
                    <EventoCard evento={evento} />

                    {ehDona && (
                      confirmando ? (
                        <div className='bg-white border border-recusado/40 rounded-lg p-2.5 flex items-center justify-between gap-2'>
                          <span className='text-xs font-medium text-recusado pl-1'>Confirmar remoção?</span>
                          <div className='flex items-center gap-2'>
                            <button
                              type='button'
                              disabled={removendo}
                              onClick={() => confirmarRemocaoEvento(evento.id)}
                              className='bg-recusado hover:opacity-90 disabled:opacity-50 text-white text-xs font-medium px-3 py-1.5 rounded cursor-pointer'
                            >
                              {removendo ? 'Removendo...' : 'Sim, remover'}
                            </button>
                            <button
                              type='button'
                              disabled={removendo}
                              onClick={() => setConfirmandoChave(null)}
                              className='border border-line text-xs font-medium text-muted hover:text-ink px-3 py-1.5 rounded cursor-pointer'
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type='button'
                          onClick={() => setConfirmandoChave(chave)}
                          className='w-full inline-flex items-center justify-center gap-1.5 bg-white border border-line hover:border-recusado text-muted hover:text-recusado text-xs font-medium py-2 rounded-lg transition-colors cursor-pointer'
                        >
                          <FaTrash className='text-[10px]' /> Remover evento
                        </button>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SOLICITAÇÕES (Apenas para a ONG logada) */}
      {aba === 'Solicitações' && ehDona && (
        <div>
          <div className='bg-white border border-line rounded-xl p-4 mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4'>
            <div className='flex flex-wrap items-center gap-2'>
              {['Todos', 'Doação', 'Adoção'].map((tipo) => (
                <button
                  key={tipo}
                  type='button'
                  onClick={() => setFiltroTipo(tipo)}
                  className={`text-xs font-medium px-3.5 py-2 rounded-lg border transition-colors cursor-pointer ${filtroTipo === tipo ? 'bg-brand-500 border-brand-500 text-white' : 'bg-surface border-line text-ink hover:border-brand-500'}`}
                >
                  {tipo === 'Todos' ? `Todos (${solicitacoes.length})` : `${tipo} (${solicitacoes.filter((s) => s.tipo === tipo).length})`}
                </button>
              ))}
            </div>

            <div className='flex flex-wrap items-center gap-3'>
              <select
                aria-label='Filtrar por status'
                value={filtroStatus}
                onChange={(e) => setFiltroStatus(e.target.value)}
                className='bg-surface border border-line focus:border-forest-500 rounded-lg px-3 py-2 text-xs text-ink outline-none cursor-pointer'
              >
                <option value='Todos'>Todos os status</option>
                <option value='Solicitado'>Solicitado</option>
                <option value='Aprovado'>Aprovado</option>
                <option value='Recusado'>Recusado</option>
              </select>

              <button
                type='button'
                onClick={carregarSolicitacoes}
                disabled={carregandoSolicitacoes}
                className='border border-line hover:border-brand-500 bg-white text-xs font-medium text-forest-800 px-3.5 py-2 rounded-lg transition-colors cursor-pointer disabled:opacity-60'
              >
                {carregandoSolicitacoes ? 'Atualizando...' : 'Atualizar lista'}
              </button>
            </div>
          </div>

          {carregandoSolicitacoes ? (
            <div className='bg-white border border-line rounded-xl py-16 text-center'>
              <p className='text-sm text-muted'>Carregando formulários recebidos...</p>
            </div>
          ) : solicitacoesFiltradas.length === 0 ? (
            <div className='bg-white border border-dashed border-line rounded-2xl py-16 px-4 flex flex-col items-center justify-center text-center'>
              <FaFileLines className='text-line text-4xl mb-3' />
              <p className='text-forest-800 font-medium'>Nenhuma solicitação encontrada</p>
              <p className='text-sm text-muted mt-1'>
                {solicitacoes.length === 0
                  ? 'Os formulários de doação e adoção enviados para a sua ONG aparecerão aqui.'
                  : 'Nenhum formulário corresponde aos filtros selecionados.'}
              </p>
            </div>
          ) : (
            <div className='flex flex-col gap-5'>
              {solicitacoesFiltradas.map((sol) => {
                const ehAdocao = sol.tipo === 'Adoção';
                const processando = atualizandoId === sol.id;
                const urlWhats = linkWhatsappSolicitante(sol, ong.nome);

                const chaveRemocao = `solicitacao-${sol.id}`;
                const confirmandoRemocao = confirmandoChave === chaveRemocao;
                const removendo = removendoChave === chaveRemocao;

                const fotosDoacao = Array.isArray(sol.doacao_fotos) ? sol.doacao_fotos : [];
                const cuidadosTexto = (sol.doacao_cuidados || '').toLowerCase();
                const vacinasTexto = (sol.vacinas_tomadas || '').trim();
                const temVacina = Boolean(vacinasTexto) && !['não informado', 'nenhuma informada', 'nenhuma'].includes(vacinasTexto.toLowerCase());
                const vacinasLower = vacinasTexto.toLowerCase();

                return (
                  <article key={sol.id} className='bg-white border border-line rounded-xl p-5 sm:p-6 shadow-sm'>
                    <div className='flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-line'>
                      <div className='flex flex-wrap items-center gap-2.5'>
                        <span className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full ${ehAdocao ? 'bg-forest-50 text-forest-700 border border-forest-200' : 'bg-brand-50 text-brand-700 border border-brand-200'}`}>
                          {ehAdocao ? <FaPaw className='text-[11px]' /> : <FaHandHoldingHeart className='text-[11px]' />}
                          {sol.tipo}
                        </span>

                        <span className={`inline-flex items-center text-xs font-semibold px-3 py-1 rounded-full border ${estiloStatus(sol.status)}`}>
                          {sol.status}
                        </span>

                        {!ehAdocao && sol.id_pet_criado && (
                          <Link
                            to={`/animais/${sol.id_pet_criado}`}
                            className='inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-forest-50 text-forest-700 border border-forest-200 hover:border-brand-500 transition-colors'
                          >
                            <FaPaw className='text-[10px] text-brand-500' /> Disponível para adoção
                          </Link>
                        )}

                        <span className='text-xs text-muted'>#{sol.id}</span>
                      </div>

                      <span className='inline-flex items-center gap-1.5 text-xs text-muted'>
                        <FaClock className='text-brand-500 text-[11px]' />
                        {formatarDataHora(sol.data_solicitacao)}
                      </span>
                    </div>

                    <div className='grid grid-cols-1 lg:grid-cols-3 gap-6 mt-5'>
                      {/* Coluna 1: Solicitante */}
                      <div className='bg-surface border border-line rounded-xl p-4 flex flex-col gap-3'>
                        <p className='text-xs font-bold tracking-wider uppercase text-forest-800'>
                          Dados do solicitante
                        </p>

                        <DadoFormulario rotulo='Nome completo' valor={sol.nome_completo} />
                        <DadoFormulario rotulo='CPF' valor={sol.cpf} />
                        <DadoFormulario rotulo='Telefone / WhatsApp' valor={sol.telefone} />
                        <DadoFormulario rotulo='E-mail' valor={sol.email} />
                        {!ehAdocao && <DadoFormulario rotulo='Endereço completo' valor={sol.endereco_completo} />}
                      </div>

                      {/* Colunas 2 e 3: Detalhes do animal */}
                      <div className='lg:col-span-2 flex flex-col gap-4'>
                        {ehAdocao ? (
                          <>
                            <div className='bg-forest-50/70 border border-forest-100 rounded-xl p-3.5 flex items-center gap-3.5'>
                              {sol.pet_foto ? (
                                <img
                                  src={urlMidia(sol.pet_foto)}
                                  alt={sol.pet_nome || 'Animal'}
                                  className='w-14 h-14 object-cover rounded-lg border border-line shrink-0'
                                />
                              ) : (
                                <div className='w-14 h-14 bg-white rounded-lg border border-line flex items-center justify-center text-forest-300 text-xl shrink-0'>
                                  <FaPaw />
                                </div>
                              )}

                              <div className='min-w-0 flex-1'>
                                <p className='text-[11px] text-muted'>Interesse em adotar</p>
                                <p className='font-display font-bold text-forest-800 truncate'>
                                  {sol.pet_nome || 'Animal removido'}
                                </p>
                                <p className='text-xs text-muted truncate'>
                                  {[sol.pet_especie, sol.pet_raca].filter(Boolean).join(' • ') || 'Sem detalhes'}
                                </p>
                              </div>

                              {sol.id_pet && (
                                <Link
                                  to={`/animais/${sol.id_pet}`}
                                  className='text-xs font-medium text-brand-600 hover:underline whitespace-nowrap'
                                >
                                  Ver animal
                                </Link>
                              )}
                            </div>

                            <div className='grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4'>
                              <DadoFormulario rotulo='Tipo de moradia' valor={sol.tipo_moradia} />
                              <DadoFormulario rotulo='Possui quintal?' valor={sol.possui_quintal} />
                              <DadoFormulario rotulo='Outros animais' valor={sol.possui_outros_animais} />
                              <DadoFormulario rotulo='Tempo disponível' valor={sol.tempo_disponivel} />
                              <DadoFormulario rotulo='Pós-adoção?' valor={sol.aceita_acompanhamento} />
                            </div>

                            <DadoFormulario rotulo='Motivo da adoção' valor={sol.motivo_adocao} />
                            {sol.observacoes && <DadoFormulario rotulo='Observações' valor={sol.observacoes} />}
                          </>
                        ) : (
                          <>
                            <div className='bg-brand-50/60 border border-brand-100 rounded-xl p-3.5 flex items-center gap-3.5'>
                              {fotosDoacao.length > 0 ? (
                                <a href={urlMidia(fotosDoacao[0])} target='_blank' rel='noreferrer' className='shrink-0'>
                                  <img
                                    src={urlMidia(fotosDoacao[0])}
                                    alt={sol.nome_animal || 'Animal para doação'}
                                    className='w-16 h-16 object-cover rounded-lg border border-brand-200'
                                  />
                                </a>
                              ) : (
                                <div className='w-16 h-16 bg-white rounded-lg border border-brand-200 flex items-center justify-center text-brand-500 text-lg shrink-0'>
                                  <FaHouse />
                                </div>
                              )}

                              <div className='min-w-0 flex-1'>
                                <p className='text-[11px] text-muted'>Animal para encaminhamento / doação</p>
                                <p className='font-display font-bold text-forest-800 truncate'>
                                  {sol.nome_animal || 'Sem nome informado'}
                                </p>
                                <p className='text-xs text-muted truncate'>
                                  {[sol.doacao_especie, sol.doacao_raca, sol.doacao_porte ? `Porte ${sol.doacao_porte}` : null, sol.doacao_sexo, sol.doacao_idade].filter(Boolean).join(' • ')}
                                </p>
                              </div>

                              {sol.id_pet_criado && (
                                <Link
                                  to={`/animais/${sol.id_pet_criado}`}
                                  className='text-xs font-medium text-brand-600 hover:underline whitespace-nowrap'
                                >
                                  Ver anúncio
                                </Link>
                              )}
                            </div>

                            {fotosDoacao.length > 1 && (
                              <div className='flex flex-wrap gap-2'>
                                {fotosDoacao.map((foto, indice) => (
                                  <a key={foto} href={urlMidia(foto)} target='_blank' rel='noreferrer' title={`Abrir foto ${indice + 1}`}>
                                    <img
                                      src={urlMidia(foto)}
                                      alt={`${sol.nome_animal || 'Animal'} - foto ${indice + 1}`}
                                      className='w-20 h-16 object-cover rounded-lg border border-line hover:border-brand-500 transition-colors'
                                    />
                                  </a>
                                ))}
                              </div>
                            )}

                            <div>
                              <p className='text-[10px] font-bold tracking-wider uppercase text-muted mb-2'>
                                Saúde e cuidados (o que já tem / não tem)
                              </p>
                              <div className='flex flex-wrap gap-2'>
                                <ItemCheck rotulo='Vacinado' ok={temVacina} />
                                <ItemCheck rotulo='Castrado' ok={cuidadosTexto.includes('castrad')} />
                                <ItemCheck rotulo='Vermifugado' ok={cuidadosTexto.includes('vermifugad')} />
                                <ItemCheck rotulo='Microchipado' ok={cuidadosTexto.includes('microchip') || cuidadosTexto.includes('chip')} />
                              </div>
                            </div>

                            <div>
                              <p className='text-[10px] font-bold tracking-wider uppercase text-muted mb-2 flex items-center gap-1.5'>
                                <FaSyringe className='text-brand-500 text-[10px]' /> Vacinas
                              </p>
                              <div className='flex flex-wrap gap-2 mb-2'>
                                <ItemCheck rotulo='Raiva' ok={vacinasLower.includes('raiva')} />
                                <ItemCheck rotulo='V8/V10' ok={vacinasLower.includes('v8') || vacinasLower.includes('v10')} />
                                <ItemCheck rotulo='V4 felina' ok={vacinasLower.includes('v4')} />
                              </div>
                              <p className='text-xs text-muted'>
                                <span className='font-medium text-forest-800'>Registro completo: </span>
                                {vacinasTexto || 'Nenhuma informada'}
                              </p>
                            </div>

                            <DadoFormulario rotulo='Descrição adicional e histórico' valor={sol.descricao_adicional} />
                          </>
                        )}
                      </div>
                    </div>

                    <div className='flex flex-wrap items-center justify-between gap-3 mt-6 pt-4 border-t border-line'>
                      <div className='flex flex-wrap items-center gap-2.5'>
                        <button
                          type='button'
                          disabled={processando || removendo || sol.status === 'Aprovado'}
                          onClick={() => responderSolicitacao(sol.id, 'Aprovado')}
                          className='inline-flex items-center gap-2 bg-aprovado hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-medium px-4 py-2.5 rounded-lg transition-opacity cursor-pointer'
                        >
                          <FaCheck />
                          {sol.status === 'Aprovado'
                            ? 'Aprovado'
                            : ehAdocao
                              ? 'Aprovar'
                              : 'Aprovar e publicar animal'}
                        </button>

                        <button
                          type='button'
                          disabled={processando || removendo || sol.status === 'Recusado'}
                          onClick={() => responderSolicitacao(sol.id, 'Recusado')}
                          className='inline-flex items-center gap-2 bg-recusado hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-medium px-4 py-2.5 rounded-lg transition-opacity cursor-pointer'
                        >
                          <FaXmark /> {sol.status === 'Recusado' ? 'Recusado' : 'Recusar'}
                        </button>

                        {sol.status !== 'Solicitado' && (
                          <button
                            type='button'
                            disabled={processando || removendo}
                            onClick={() => responderSolicitacao(sol.id, 'Solicitado')}
                            className='border border-line hover:border-forest-500 text-xs font-medium text-muted hover:text-forest-800 px-3.5 py-2.5 rounded-lg transition-colors cursor-pointer disabled:opacity-45'
                          >
                            Voltar para Solicitado
                          </button>
                        )}
                      </div>

                      <div className='flex flex-wrap items-center gap-2.5'>
                        {urlWhats && (
                          <a
                            href={urlWhats}
                            target='_blank'
                            rel='noreferrer'
                            className='inline-flex items-center gap-2 bg-forest-700 hover:bg-forest-800 text-white text-xs font-medium px-4 py-2.5 rounded-lg transition-colors'
                          >
                            <FaWhatsapp className='text-sm' /> Responder no WhatsApp
                          </a>
                        )}

                        {confirmandoRemocao ? (
                          <div className='inline-flex items-center gap-1.5 bg-surface border border-recusado/40 rounded-lg px-2.5 py-1.5'>
                            <span className='text-xs font-medium text-recusado'>Remover?</span>
                            <button
                              type='button'
                              disabled={removendo}
                              onClick={() => confirmarRemocaoSolicitacao(sol.id)}
                              className='bg-recusado hover:opacity-90 disabled:opacity-50 text-white text-xs font-medium px-2.5 py-1 rounded cursor-pointer'
                            >
                              {removendo ? 'Removendo...' : 'Sim'}
                            </button>
                            <button
                              type='button'
                              disabled={removendo}
                              onClick={() => setConfirmandoChave(null)}
                              className='border border-line bg-white text-xs font-medium text-muted hover:text-ink px-2.5 py-1 rounded cursor-pointer'
                            >
                              Não
                            </button>
                          </div>
                        ) : (
                          <button
                            type='button'
                            disabled={processando}
                            onClick={() => setConfirmandoChave(chaveRemocao)}
                            className='inline-flex items-center gap-1.5 border border-line hover:border-recusado text-muted hover:text-recusado text-xs font-medium px-3.5 py-2.5 rounded-lg transition-colors cursor-pointer disabled:opacity-45'
                          >
                            <FaTrash className='text-[10px]' /> Remover
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default Ong