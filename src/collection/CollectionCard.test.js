import React from 'react'
import {render, waitFor} from '@testing-library/react'
import html2canvas from 'html2canvas'
import CollectionCard from './CollectionCard'

jest.mock('html2canvas', () => jest.fn())
jest.mock('../components/Modal', () => () => null)

test('captures the compact army summary immediately without loading artwork', async () => {
    const stats = {title: 'Space Marines', image: 'https://example.org/banner.png',
        points: 4357, owned: 21, assembled: 9, painted: 9, range: 11, collected: 11, complete: true}
    html2canvas.mockResolvedValue({toBlob: callback => callback(null)})
    const {container, rerender} = render(<CollectionCard stats={stats}/>)
    await waitFor(() => expect(html2canvas).toHaveBeenCalledWith(container.firstChild,
        expect.objectContaining({scale: 3})))
    rerender(<CollectionCard stats={{...stats}}/>)
    await waitFor(() => expect(html2canvas).toHaveBeenCalledTimes(1))
    expect(container.firstChild.querySelector('img')).toBeNull()
    expect(container.textContent).toContain(stats.title)
    expect(container.textContent).toContain('✦ 11 / 11')
})
