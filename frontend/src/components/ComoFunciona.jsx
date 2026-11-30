import React from 'react'
import { FaFileSignature, FaHeart, FaMagnifyingGlass } from 'react-icons/fa6'

const passos = [
  {
    numero: '01',
    titulo: 'Escolha seu novo amigo',
    descricao: 'Navegue pelos animais disponíveis, filtre por espécie, porte ou sexo e confira as informações de saúde.',
    icone: <FaMagnifyingGlass />,
  },
  {
    numero: '02',
    titulo: 'Envie o formulário',
    descricao: 'Preencha a solicitação de adoção diretamente na página do pet para que a ONG conheça seu perfil.',
    icone: <FaFileSignature />,
  },
  {
    numero: '03',
    titulo: 'Combine com a ONG',
    descricao: 'A equipe da ONG analisa o pedido, entra em contato e organiza a adoção responsável.',
    icone: <FaHeart />,
  },
]

const ComoFunciona = () => {
  return (
    <section className='mt-10'>
      <div className='mb-5'>
        <h2 className='font-display text-xl font-bold text-forest-800'>Como funciona a adoção</h2>
        <p className='text-sm text-muted mt-1'>Um processo simples, transparente e seguro para você e para o animal.</p>
      </div>

      <div className='grid grid-cols-1 md:grid-cols-3 gap-4'>
        {passos.map((passo) => (
          <div
            key={passo.numero}
            className='bg-white border border-line rounded-xl p-5 flex flex-col gap-3 hover:shadow-md transition-shadow'
          >
            <div className='flex items-center justify-between'>
              <div className='w-10 h-10 rounded-lg bg-brand-50 text-brand-500 flex items-center justify-center text-base'>
                {passo.icone}
              </div>
              <span className='font-display text-lg font-bold text-brand-300'>{passo.numero}</span>
            </div>

            <div>
              <h3 className='font-display text-base font-semibold text-forest-800'>{passo.titulo}</h3>
              <p className='text-xs text-muted leading-relaxed mt-1'>{passo.descricao}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

export default ComoFunciona
