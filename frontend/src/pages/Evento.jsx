import React, { useContext, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  FaArrowLeft, FaCalendarDays, FaCheck, FaClock, FaFileLines, FaHeart, FaLocationDot,
  FaMoneyBillWave, FaPaw, FaScissors, FaSyringe, FaTrash, FaTriangleExclamation, FaUsers, FaWhatsapp,
} from 'react-icons/fa6'
import { AdocaoContext } from '../context/AdocaoContext'
import AvatarOng from '../components/AvatarOng'
import EventoCard from '../components/EventoCard'
import { whatsappOng } from '../utils/ong'

const icones = {
  seringa: <FaSyringe />,
  tesoura: <FaScissors />,
  dinheiro: <FaMoneyBillWave />,
  documento: <FaFileLines />,
  aviso: <FaTriangleExclamation />,
  coracao: <FaHeart />,
  pata: <FaPaw />,
}

const Linha = ({ icone, rotulo, valor }) => (
  <div className='flex items-start gap-3'>
    <span className='text-brand-500 mt-0.5'>{icone}</span>
    <div>
      <p className='text-[11px] text-muted'>{rotulo}</p>
      <p className='text-sm font-medium text-forest-800'>{valor}</p>
    </div>
  </div>
)

const Evento = () => {
  const { eventoId } = useParams();
  const navigate = useNavigate();
  const { eventos, buscarOng, ongLogada, removerEvento } = useContext(AdocaoContext);

  const evento = eventos.find((item) => item.id === Number(eventoId));
  const [confirmandoRemocao, setConfirmandoRemocao] = useState(false);
  const [removendo, setRemovendo] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
    setConfirmandoRemocao(false);
  }, [eventoId]);

  if (!evento) {
    return (
      <div className='px-4 sm:px-6 lg:px-8 py-16 text-center'>
        <p className='text-sm text-muted'>Evento não encontrado.</p>
        <Link to='/eventos' className='inline-block mt-4 text-sm font-medium text-brand-600 hover:text-brand-700'>
          Voltar para os eventos
        </Link>
      </div>
    )
  }

  const ong = buscarOng(evento.id_ong);
  const ehDona = Boolean(ongLogada && ongLogada.id === evento.id_ong);
  const outros = eventos.filter((item) => item.id !== evento.id).slice(0, 3);
  const numeroWhats = whatsappOng(ong);

  const confirmarRemocao = async () => {
    setRemovendo(true);
    const ok = await removerEvento(evento.id);
    setRemovendo(false);
    if (ok) navigate(`/ongs/${evento.id_ong}`);
  };

  return (
    <div className='px-4 sm:px-6 lg:px-8 py-6'>

      <Link to='/eventos' className='inline-flex items-center gap-2 text-sm text-muted hover:text-ink mb-5'>
        <FaArrowLeft className='text-xs' /> Voltar para os eventos
      </Link>

      {/* Foto + ficha */}
      <div className='flex flex-col lg:flex-row gap-6'>

        <div className='flex-1 flex justify-center'>
          <img
            src={evento.imagem}
            alt={evento.titulo}
            className='max-w-full max-h-112 rounded-xl border border-line'
          />
        </div>

        <div className='w-full lg:w-96 bg-white border border-line rounded-xl p-5'>
          <span className='inline-block bg-brand-50 text-brand-600 text-[11px] font-semibold px-2.5 py-1 rounded'>
            {evento.tipo}
          </span>

          <h1 className='font-display text-2xl font-bold text-forest-800 mt-3 leading-tight'>{evento.titulo}</h1>

          <div className='border-t border-line my-4'></div>

          <div className='flex flex-col gap-4'>
            <Linha icone={<FaCalendarDays />} rotulo='Data' valor={evento.data} />
            <Linha icone={<FaClock />} rotulo='Horário' valor={evento.horario} />
            <Linha icone={<FaLocationDot />} rotulo='Local' valor={evento.local} />

            {evento.detalhes.map((detalhe) => (
              <Linha key={detalhe.rotulo} icone={icones[detalhe.icone]} rotulo={detalhe.rotulo} valor={detalhe.valor} />
            ))}

            <Linha icone={<FaUsers />} rotulo='Acesso' valor={evento.publico} />
          </div>

          {ehDona && (
            <div className='mt-5 pt-4 border-t border-line'>
              {confirmandoRemocao ? (
                <div className='bg-surface border border-recusado/40 rounded-lg p-3 flex items-center justify-between gap-2'>
                  <span className='text-xs font-medium text-recusado'>Remover evento?</span>
                  <div className='flex items-center gap-2'>
                    <button
                      type='button'
                      disabled={removendo}
                      onClick={confirmarRemocao}
                      className='bg-recusado hover:opacity-90 disabled:opacity-50 text-white text-xs font-medium px-3 py-1.5 rounded cursor-pointer'
                    >
                      {removendo ? 'Removendo...' : 'Sim, remover'}
                    </button>
                    <button
                      type='button'
                      disabled={removendo}
                      onClick={() => setConfirmandoRemocao(false)}
                      className='border border-line bg-white text-xs font-medium text-muted hover:text-ink px-3 py-1.5 rounded cursor-pointer'
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type='button'
                  onClick={() => setConfirmandoRemocao(true)}
                  className='w-full inline-flex items-center justify-center gap-2 border border-line hover:border-recusado text-muted hover:text-recusado text-sm font-medium py-2.5 rounded-lg transition-colors cursor-pointer'
                >
                  <FaTrash className='text-xs' /> Remover evento
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Descrição, requisitos e ONG */}
      <div className='grid grid-cols-1 lg:grid-cols-3 gap-5 mt-6'>

        <div className='bg-white border border-line rounded-xl p-5'>
          <p className='font-display font-semibold text-forest-800 mb-3'>Sobre o evento</p>
          <p className='text-sm text-muted leading-relaxed'>{evento.sobre}</p>
        </div>

        <div className='bg-white border border-line rounded-xl p-5'>
          <p className='font-display font-semibold text-forest-800 mb-3'>O que levar</p>
          <ul className='flex flex-col gap-2.5'>
            {evento.requisitos.map((item) => (
              <li key={item} className='flex items-start gap-2 text-sm text-ink'>
                <span className='w-4 h-4 mt-0.5 rounded bg-aprovado text-white text-[9px] flex items-center justify-center shrink-0'>
                  <FaCheck />
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>

        {ong && (
          <div className='bg-white border border-line rounded-xl p-5 flex flex-col'>
            <p className='text-[11px] text-muted mb-2'>Organizado por</p>

            <div className='flex items-center gap-2'>
              <AvatarOng ong={ong} className='w-8 h-8 rounded-full text-[10px]' />
              <div>
                <p className='font-display font-semibold text-forest-800 leading-tight'>{ong.nome}</p>
                <p className='text-[11px] text-muted'>{ong.cidade || 'Local não informado'}</p>
              </div>
            </div>

            <p className='text-sm text-muted leading-relaxed mt-3'>{ong.descricao}</p>

            <Link to={`/ongs/${ong.id}`} className='text-sm font-medium text-brand-600 hover:text-brand-700 underline mt-3'>
              Ver perfil da ONG
            </Link>

            {numeroWhats && (
              <>
                <div className='border-t border-line my-4'></div>

                <p className='text-sm font-medium text-forest-800'>Dúvidas sobre o evento?</p>
                <a
                  href={`https://wa.me/${numeroWhats}?text=${encodeURIComponent(`Olá! Tenho uma dúvida sobre o evento "${evento.titulo}" que vi na Rede ADota.`)}`}
                  target='_blank'
                  rel='noreferrer'
                  className='flex items-center justify-center gap-2 bg-forest-700 hover:bg-forest-800 text-white text-sm font-medium py-2.5 rounded-lg transition-colors mt-3'
                >
                  <FaWhatsapp /> Falar com a ONG
                </a>
              </>
            )}
          </div>
        )}
      </div>

      {/* Outros eventos */}
      {outros.length > 0 && (
        <section className='mt-10'>
          <div className='flex items-end justify-between gap-4 mb-4'>
            <p className='font-display text-lg font-bold text-forest-800'>Outros eventos</p>
            <Link to='/eventos' className='text-sm font-medium text-brand-600 hover:text-brand-700 whitespace-nowrap'>
              Ver todos
            </Link>
          </div>

          <div className='grid grid-cols-1 md:grid-cols-3 gap-5'>
            {outros.map((item) => <EventoCard key={item.id} evento={item} />)}
          </div>
        </section>
      )}
    </div>
  )
}

export default Evento